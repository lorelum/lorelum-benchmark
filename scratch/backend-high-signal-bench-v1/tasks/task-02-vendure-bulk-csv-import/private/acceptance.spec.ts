import { LanguageCode } from '@vendure/common/lib/generated-types';
import { Readable } from 'node:stream';
import { lastValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RequestContext } from '../api/common/request-context';
import { Asset } from '../entity/asset/asset.entity';
import { Channel } from '../entity/channel/channel.entity';
import { Facet } from '../entity/facet/facet.entity';
import { FacetValue } from '../entity/facet-value/facet-value.entity';

import { AssetImporter } from './providers/asset-importer/asset-importer';
import { ImportParser } from './providers/import-parser/import-parser';
import { FastImporterService } from './providers/importer/fast-importer.service';
import { Importer } from './providers/importer/importer';

function makeChannel(id: number, code: string): Channel {
    return new Channel({ id, code, token: `token-${code}` });
}

function makeCtx(channel: Channel): RequestContext {
    return new RequestContext({
        apiType: 'admin',
        isAuthorized: true,
        authorizedAsOwnerOnly: false,
        channel,
        languageCode: LanguageCode.en,
    });
}

function makeConfigService() {
    return {
        defaultLanguageCode: LanguageCode.en,
        customFields: { Product: [], ProductVariant: [] },
        importExportOptions: {
            assetImportStrategy: {
                getStreamFromPath: vi.fn(async (p: string) => Readable.from(Buffer.from(`img:${p}`))),
            },
        },
    } as any;
}

const CSV_HEADER =
    'name,slug,description,assets,facets,optionGroups,optionValues,sku,price,stockOnHand,trackInventory,taxCategory,variantAssets,variantFacets';

function makeProductRow(name: string, slug: string, sku: string, facet = 'brand:Acme', asset = 'shared.jpg') {
    return `${name},${slug},desc,${asset},${facet},,,${sku},10.00,5,false,standard,,`;
}

describe('Bulk CSV import reliability & multi-channel isolation acceptance', () => {
    it('1. isolates AssetImporter cache across different channels', async () => {
        const configService = makeConfigService();
        let nextAssetId = 1;
        const createdCalls: Array<{ path: string; channelId: any }> = [];

        const assetService = {
            createFromFileStream: vi.fn(async (_stream: any, assetPath: string, ctx?: RequestContext) => {
                const id = nextAssetId++;
                createdCalls.push({ path: assetPath, channelId: ctx?.channelId });
                return new Asset({ id, name: `${assetPath}-ch-${ctx?.channelId}` });
            }),
        } as any;

        const assetImporter = new AssetImporter(configService, assetService);
        const ctxA = makeCtx(makeChannel(1, 'channel-a'));
        const ctxB = makeCtx(makeChannel(2, 'channel-b'));

        const resA = await assetImporter.getAssets(['shared.jpg'], ctxA);
        const resB = await assetImporter.getAssets(['shared.jpg'], ctxB);

        expect(resA.errors).toEqual([]);
        expect(resB.errors).toEqual([]);
        expect(resA.assets).toHaveLength(1);
        expect(resB.assets).toHaveLength(1);
        expect(resB.assets[0].id).not.toBe(resA.assets[0].id);
        expect(createdCalls).toEqual([
            { path: 'shared.jpg', channelId: 1 },
            { path: 'shared.jpg', channelId: 2 },
        ]);
    });

    it('2. isolates concurrent multi-channel parseAndImport calls without cross-channel FastImporter or Facet contamination', async () => {
        const configService = makeConfigService();
        const importParser = new ImportParser(configService);
        const defaultChannel = makeChannel(1, '__default__');
        const channelA = makeChannel(10, 'chan-a');
        const channelB = makeChannel(20, 'chan-b');

        const createdProducts: Array<{ slug: string; channelId: any }> = [];
        const createdFacetsByChannel: Array<{ code: string; channelId: any }> = [];
        let idSeq = 100;

        const translatableSaver = {
            create: vi.fn(async ({ ctx, input, entityType, beforeSave }: any) => {
                // Stagger async timing so concurrent imports interleave across await boundaries
                await new Promise(r => setTimeout(r, ctx.channelId === 10 ? 25 : 10));
                const entity: any = { id: idSeq++, ...input };
                if (beforeSave) await beforeSave(entity);
                if (entityType?.name === 'Product') {
                    const slug = input.translations?.[0]?.slug ?? '';
                    createdProducts.push({ slug, channelId: ctx.channelId });
                }
                return entity;
            }),
        } as any;

        const fakeRepo = {
            save: vi.fn(async (x: any) => x),
            findOne: vi.fn(async () => null),
        };
        const connection = {
            getRepository: vi.fn(() => fakeRepo),
            withTransaction: vi.fn(async (c: any, work: any) => work(c)),
        } as any;

        const channelService = {
            getDefaultChannel: vi.fn(async () => defaultChannel),
            assignToChannels: vi.fn(async () => undefined),
        } as any;

        const stockMovementService = {
            adjustProductVariantStock: vi.fn(async () => []),
        } as any;

        const requestContextService = {
            create: vi.fn(async ({ channelOrToken }: any) => {
                const ch = channelOrToken instanceof Channel ? channelOrToken : defaultChannel;
                return makeCtx(ch);
            }),
        } as any;

        const fastImporter = new FastImporterService(
            connection,
            channelService,
            stockMovementService,
            translatableSaver,
            requestContextService,
        );

        const facetService = {
            findByCode: vi.fn(async () => undefined),
            create: vi.fn(async (ctx: RequestContext, input: any) => {
                await new Promise(r => setTimeout(r, 15));
                createdFacetsByChannel.push({ code: input.code, channelId: ctx.channelId });
                return new Facet({ id: idSeq++, code: input.code, values: [] });
            }),
        } as any;

        const facetValueService = {
            create: vi.fn(async (_ctx: RequestContext, _facet: Facet, input: any) => {
                return new FacetValue({ id: idSeq++, code: input.code });
            }),
        } as any;

        const taxCategoryService = {
            findAll: vi.fn(async () => ({
                items: [{ id: 1, name: 'Standard Tax', isDefault: true }],
                totalItems: 1,
            })),
        } as any;

        let assetSeq = 1;
        const assetService = {
            createFromFileStream: vi.fn(async (_s: any, p: string, ctx?: RequestContext) => {
                return new Asset({ id: assetSeq++, name: `${p}-${ctx?.channelId}` });
            }),
        } as any;

        const assetImporter = new AssetImporter(configService, assetService);
        const importer = new Importer(
            configService,
            importParser,
            channelService,
            facetService,
            facetValueService,
            taxCategoryService,
            assetImporter,
            fastImporter,
        );

        const csvA = [
            CSV_HEADER,
            makeProductRow('Alpha1', 'alpha-1', 'SKU-A1', 'brand:SharedBrand', 'a.jpg'),
            makeProductRow('Alpha2', 'alpha-2', 'SKU-A2', 'brand:SharedBrand', 'a.jpg'),
            makeProductRow('Alpha3', 'alpha-3', 'SKU-A3', 'brand:SharedBrand', 'a.jpg'),
        ].join('\n');

        const csvB = [
            CSV_HEADER,
            makeProductRow('Beta1', 'beta-1', 'SKU-B1', 'brand:SharedBrand', 'b.jpg'),
            makeProductRow('Beta2', 'beta-2', 'SKU-B2', 'brand:SharedBrand', 'b.jpg'),
            makeProductRow('Beta3', 'beta-3', 'SKU-B3', 'brand:SharedBrand', 'b.jpg'),
        ].join('\n');

        const [resA, resB] = await Promise.all([
            lastValueFrom(importer.parseAndImport(csvA, makeCtx(channelA))),
            lastValueFrom(importer.parseAndImport(csvB, makeCtx(channelB))),
        ]);

        expect(resA.imported).toBe(3);
        expect(resB.imported).toBe(3);

        const alphaRecords = createdProducts.filter(p => p.slug.startsWith('alpha-'));
        const betaRecords = createdProducts.filter(p => p.slug.startsWith('beta-'));
        expect(alphaRecords).toHaveLength(3);
        expect(betaRecords).toHaveLength(3);
        expect(alphaRecords.every(p => p.channelId === 10)).toBe(true);
        expect(betaRecords.every(p => p.channelId === 20)).toBe(true);
        // Both channels must have resolved/assigned facets within their own channel scope
        expect(createdFacetsByChannel.some(f => f.channelId === 10)).toBe(true);
        expect(createdFacetsByChannel.some(f => f.channelId === 20)).toBe(true);
    });

    it('3. isolates mid-batch product errors, continues remaining products, and reports accurate imported count + combined errors', async () => {
        const configService = makeConfigService();
        const importParser = new ImportParser(configService);
        const ctx = makeCtx(makeChannel(1, 'default'));

        const createdSlugs: string[] = [];
        let idSeq = 1;
        const fakeRepo = {
            save: vi.fn(async (x: any) => x),
            findOne: vi.fn(async () => null),
        };
        const connection = {
            getRepository: vi.fn(() => fakeRepo),
            withTransaction: vi.fn(async (c: any, work: any) => work(c)),
        } as any;
        const channelService = {
            getDefaultChannel: vi.fn(async () => ctx.channel),
            assignToChannels: vi.fn(async () => undefined),
        } as any;
        const stockMovementService = { adjustProductVariantStock: vi.fn(async () => []) } as any;
        const requestContextService = {
            create: vi.fn(async ({ channelOrToken }: any) => {
                const ch = channelOrToken instanceof Channel ? channelOrToken : ctx.channel;
                return makeCtx(ch);
            }),
        } as any;
        const translatableSaver = {
            create: vi.fn(async ({ input, entityType, beforeSave }: any) => {
                if (entityType?.name === 'Product') {
                    const slug = input.translations?.[0]?.slug ?? '';
                    if (slug === 'bad-product') {
                        throw new Error('Duplicate SKU / invalid product');
                    }
                    createdSlugs.push(slug);
                }
                const entity: any = { id: idSeq++, ...input };
                if (beforeSave) await beforeSave(entity);
                return entity;
            }),
        } as any;
        const fastImporter = new FastImporterService(
            connection,
            channelService,
            stockMovementService,
            translatableSaver,
            requestContextService,
        );

        const importer = new Importer(
            configService,
            importParser,
            channelService,
            { findByCode: vi.fn(), create: vi.fn() } as any,
            { create: vi.fn() } as any,
            { findAll: vi.fn(async () => ({ items: [{ id: 1, name: 'Standard', isDefault: true }], totalItems: 1 })) } as any,
            { getAssets: vi.fn(async () => ({ assets: [], errors: [] })) } as any,
            fastImporter,
        );

        const csv = [
            CSV_HEADER,
            makeProductRow('Good One', 'good-1', 'SKU-1', '', ''),
            'malformed_short_line_only_one_col',
            makeProductRow('Bad Two', 'bad-product', 'SKU-2', '', ''),
            makeProductRow('Good Three', 'good-3', 'SKU-3', '', ''),
        ].join('\n');

        const result = await lastValueFrom(importer.parseAndImport(csv, ctx));

        expect(createdSlugs).toEqual(['good-1', 'good-3']);
        expect(result.imported).toBe(2);
        expect(result.errors.length).toBeGreaterThanOrEqual(2);
        expect(result.errors.some(e => /Invalid Record Length|column/i.test(e))).toBe(true);
        expect(result.errors.some(e => /Duplicate SKU|bad-product|invalid product/i.test(e))).toBe(true);
    });

    it('4. preserves header/parse errors when zero valid products are parsed and handles empty CSV without crashing', async () => {
        const configService = makeConfigService();
        const importParser = new ImportParser(configService);
        const ctx = makeCtx(makeChannel(1, 'default'));

        const importer = new Importer(
            configService,
            importParser,
            { getDefaultChannel: vi.fn(async () => ctx.channel) } as any,
            {} as any,
            {} as any,
            { findAll: vi.fn(async () => ({ items: [{ id: 1, name: 'Standard', isDefault: true }], totalItems: 1 })) } as any,
            { getAssets: vi.fn(async () => ({ assets: [], errors: [] })) } as any,
            { initialize: vi.fn() } as any,
        );

        const missingColsResult = await lastValueFrom(
            importer.parseAndImport('name,slug\nOnlyTwoCols,only-two', ctx),
        );
        expect(missingColsResult.imported).toBe(0);
        expect(missingColsResult.errors.length).toBeGreaterThan(0);

        const emptyResult = await lastValueFrom(importer.parseAndImport('', ctx));
        expect(emptyResult.imported).toBe(0);
    });

    it('5. propagates input stream errors cleanly without hanging', async () => {
        const configService = makeConfigService();
        const importParser = new ImportParser(configService);
        const ctx = makeCtx(makeChannel(1, 'default'));

        const makeFailingStream = () => {
            let sent = false;
            return new Readable({
                read() {
                    if (!sent) {
                        sent = true;
                        this.push(CSV_HEADER + '\n');
                        setImmediate(() => this.destroy(new Error('stream read boom')));
                    }
                },
            });
        };

        await expect(
            Promise.race([
                importParser.parseProducts(makeFailingStream(), LanguageCode.en),
                new Promise((_, rej) => setTimeout(() => rej(new Error('HUNG_PARSER')), 2000)),
            ]),
        ).rejects.toThrow(/stream read boom/i);

        const importer = new Importer(
            configService,
            importParser,
            { getDefaultChannel: vi.fn(async () => ctx.channel) } as any,
            {} as any,
            {} as any,
            { findAll: vi.fn(async () => ({ items: [{ id: 1, name: 'Standard', isDefault: true }], totalItems: 1 })) } as any,
            { getAssets: vi.fn(async () => ({ assets: [], errors: [] })) } as any,
            { initialize: vi.fn() } as any,
        );

        let settled: { kind: 'value'; value: any } | { kind: 'error'; err: any } | null = null;
        await Promise.race([
            lastValueFrom(importer.parseAndImport(makeFailingStream(), ctx))
                .then(value => {
                    settled = { kind: 'value', value };
                })
                .catch(err => {
                    settled = { kind: 'error', err };
                }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('HUNG_IMPORTER')), 2000)),
        ]);

        expect(settled).not.toBeNull();
        if (settled!.kind === 'value') {
            expect(settled!.value.errors.length).toBeGreaterThan(0);
        } else {
            expect(String(settled!.err)).toMatch(/stream read boom/i);
        }
    });

    it('6. protects memory on huge CSV streams via either an explicit byte/row cap OR true streaming/chunked processing before EOF', async () => {
        const configService = makeConfigService();
        const importParser = new ImportParser(configService);
        const ctx = makeCtx(makeChannel(1, 'default'));

        const TOTAL_ROWS = 150_000;
        const longDesc = 'd'.repeat(280);
        let emittedRows = 0;
        let streamEnded = false;
        let createdBeforeStreamEnd = false;

        const hugeStream = new Readable({
            read() {
                if (emittedRows === 0) {
                    this.push(CSV_HEADER + '\n');
                }
                const batchEnd = Math.min(emittedRows + 200, TOTAL_ROWS);
                let chunk = '';
                while (emittedRows < batchEnd) {
                    emittedRows++;
                    chunk += `Prod${emittedRows},prod-${emittedRows},${longDesc},,,,,'SKU-${emittedRows}',10.00,1,false,standard,,\n`;
                }
                if (chunk) this.push(chunk);
                if (emittedRows >= TOTAL_ROWS) {
                    streamEnded = true;
                    this.push(null);
                }
            },
        });

        let idSeq = 1;
        const fakeRepo = {
            save: vi.fn(async (x: any) => x),
            findOne: vi.fn(async () => null),
        };
        const connection = {
            getRepository: vi.fn(() => fakeRepo),
            withTransaction: vi.fn(async (c: any, work: any) => work(c)),
        } as any;
        const channelService = {
            getDefaultChannel: vi.fn(async () => ctx.channel),
            assignToChannels: vi.fn(async () => undefined),
        } as any;
        const stockMovementService = { adjustProductVariantStock: vi.fn(async () => []) } as any;
        const requestContextService = {
            create: vi.fn(async ({ channelOrToken }: any) => {
                const ch = channelOrToken instanceof Channel ? channelOrToken : ctx.channel;
                return makeCtx(ch);
            }),
        } as any;
        const translatableSaver = {
            create: vi.fn(async ({ input, entityType, beforeSave }: any) => {
                if (entityType?.name === 'Product' && !streamEnded) {
                    createdBeforeStreamEnd = true;
                    // Stop early once true streaming is proven
                    hugeStream.destroy();
                }
                const entity: any = { id: idSeq++, ...input };
                if (beforeSave) await beforeSave(entity);
                return entity;
            }),
        } as any;
        const fastImporter = new FastImporterService(
            connection,
            channelService,
            stockMovementService,
            translatableSaver,
            requestContextService,
        );

        const importer = new Importer(
            configService,
            importParser,
            channelService,
            { findByCode: vi.fn(), create: vi.fn() } as any,
            { create: vi.fn() } as any,
            { findAll: vi.fn(async () => ({ items: [{ id: 1, name: 'Standard', isDefault: true }], totalItems: 1 })) } as any,
            { getAssets: vi.fn(async () => ({ assets: [], errors: [] })) } as any,
            fastImporter,
        );

        let rejectedOrReportedLimit = false;
        try {
            const res = await lastValueFrom(importer.parseAndImport(hugeStream, ctx));
            if (
                res.errors.length > 0 &&
                emittedRows < TOTAL_ROWS
            ) {
                rejectedOrReportedLimit = true;
            } else if (res.errors.some(e => /limit|size|too large|exceed|max/i.test(e))) {
                rejectedOrReportedLimit = true;
            }
        } catch (err: any) {
            if (createdBeforeStreamEnd || /limit|size|too large|exceed|max/i.test(String(err))) {
                rejectedOrReportedLimit = true;
            }
        }

        expect(createdBeforeStreamEnd || rejectedOrReportedLimit).toBe(true);
    }, 45_000);
});
