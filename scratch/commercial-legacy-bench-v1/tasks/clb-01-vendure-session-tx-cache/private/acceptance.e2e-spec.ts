/* eslint-disable @typescript-eslint/no-non-null-assertion */
import {
    CachedSession,
    mergeConfig,
    Order,
    RequestContext,
    Session,
    SessionCacheStrategy,
    SessionService,
    TransactionalConnection,
} from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { initialData } from '../../../e2e-common/e2e-initial-data';
import { TEST_SETUP_TIMEOUT_MS, testConfig } from '../../../e2e-common/test-config';

import { testSuccessfulPaymentMethod } from './fixtures/test-payment-methods';
import {
    addItemToOrderDocument,
    addPaymentDocument,
    getActiveOrderDocument,
    setCustomerDocument,
} from './graphql/shop-definitions';
import { proceedToArrangingPayment } from './utils/test-order-utils';

const testSessionCache = new Map<string, CachedSession>();

class AcceptanceSessionCacheStrategy implements SessionCacheStrategy {
    clear() {
        testSessionCache.clear();
    }
    delete(sessionToken: string) {
        testSessionCache.delete(sessionToken);
    }
    get(sessionToken: string) {
        return testSessionCache.get(sessionToken);
    }
    set(session: CachedSession) {
        testSessionCache.set(session.token, session);
    }
}

describe('Acceptance: Session active order transactional cache consistency', () => {
    const { server, shopClient } = createTestEnvironment(
        mergeConfig(testConfig(), {
            authOptions: {
                sessionCacheStrategy: new AcceptanceSessionCacheStrategy(),
                sessionCacheTTL: 60,
            },
            paymentOptions: {
                paymentMethodHandlers: [testSuccessfulPaymentMethod],
            },
        }),
    );

    beforeAll(async () => {
        await server.init({
            initialData: {
                ...initialData,
                paymentMethods: [
                    {
                        name: testSuccessfulPaymentMethod.code,
                        handler: { code: testSuccessfulPaymentMethod.code, arguments: [] },
                    },
                ],
            },
            productsCsvPath: path.join(__dirname, 'fixtures/e2e-products-minimal.csv'),
            customerCount: 1,
        });
    }, TEST_SETUP_TIMEOUT_MS);

    afterAll(async () => {
        await server.destroy();
    });

    async function prepareChange(operation: 'set' | 'unset') {
        shopClient.setHeader('Authorization', null);
        const { addItemToOrder } = await shopClient.query(addItemToOrderDocument, {
            productVariantId: 'T_1',
            quantity: 1,
        });
        expect(addItemToOrder).toHaveProperty('id');
        const service = server.app.get(SessionService);
        const connection = server.app.get(TransactionalConnection);
        const token = shopClient.getAuthToken();
        const initialSession = (await service.getSessionFromToken(token))!;
        expect(initialSession.activeOrderId).toBeDefined();
        const order = await connection.rawConnection.getRepository(Order).findOneOrFail({
            where: { id: initialSession.activeOrderId! },
        });
        if (operation === 'set') {
            await service.unsetActiveOrder(RequestContext.empty(), initialSession);
        }
        const session = (await service.getSessionFromToken(token))!;
        const change = (ctx: RequestContext) =>
            operation === 'set'
                ? service.setActiveOrder(ctx, session, order)
                : service.unsetActiveOrder(ctx, session);
        const readDatabaseSession = () =>
            connection.rawConnection.getRepository(Session).findOneOrFail({ where: { id: session.id } });
        return { service, connection, token, session, order, change, readDatabaseSession };
    }

    it.each(['set', 'unset'] as const)(
        'preserves the committed active order after %s rolls back',
        async operation => {
            const { service, connection, token, session, change, readDatabaseSession } =
                await prepareChange(operation);

            await expect(
                connection.withTransaction(async ctx => {
                    await change(ctx);
                    throw new Error('Roll back the active order change');
                }),
            ).rejects.toThrow('Roll back the active order change');

            expect((await readDatabaseSession()).activeOrderId).toBe(session.activeOrderId);
            expect((await service.getSessionFromToken(token))!.activeOrderId).toBe(session.activeOrderId);
        },
    );

    it.each(['set', 'unset'] as const)(
        'exposes the new active order only after %s commits',
        async operation => {
            const { service, connection, token, session, order, change, readDatabaseSession } =
                await prepareChange(operation);
            const expectedOrderId = operation === 'set' ? order.id : null;

            const updatedSession = await connection.withTransaction(async ctx => {
                const updated = await change(ctx);
                expect(updated.activeOrderId).toBe(expectedOrderId);
                expect(testSessionCache.get(token)!.activeOrderId).toBe(session.activeOrderId);
                return updated;
            });

            expect(updatedSession.activeOrderId).toBe(expectedOrderId);
            expect((await readDatabaseSession()).activeOrderId).toBe(expectedOrderId);
            expect((await service.getSessionFromToken(token))!.activeOrderId).toBe(expectedOrderId);
            const { activeOrder } = await shopClient.query(getActiveOrderDocument);
            expect(activeOrder?.id ?? null).toBe(operation === 'set' ? `T_${order.id}` : null);
        },
    );

    it.each(['set', 'unset'] as const)(
        'updates the cache immediately for %s outside a transaction',
        async operation => {
            const { service, token, order, change, readDatabaseSession } = await prepareChange(operation);
            const expectedOrderId = operation === 'set' ? order.id : null;

            await change(RequestContext.empty());

            expect(testSessionCache.get(token)!.activeOrderId).toBe(expectedOrderId);
            expect((await readDatabaseSession()).activeOrderId).toBe(expectedOrderId);
            expect((await service.getSessionFromToken(token))!.activeOrderId).toBe(expectedOrderId);
        },
    );

    it.each(['set', 'unset'] as const)(
        'does not publish %s after a savepoint commits but the outer transaction rolls back',
        async operation => {
            const { service, connection, token, session, change, readDatabaseSession } =
                await prepareChange(operation);

            await expect(
                connection.withTransaction(async ctx => {
                    await connection.withTransaction(ctx, change);
                    expect(testSessionCache.get(token)!.activeOrderId).toBe(session.activeOrderId);
                    throw new Error('Roll back the outer transaction');
                }),
            ).rejects.toThrow('Roll back the outer transaction');

            expect((await readDatabaseSession()).activeOrderId).toBe(session.activeOrderId);
            expect((await service.getSessionFromToken(token))!.activeOrderId).toBe(session.activeOrderId);
        },
    );

    it.each(['set', 'unset'] as const)(
        'preserves committed state when %s rolls back to a savepoint and the outer transaction commits',
        async operation => {
            const { service, connection, token, session, change, readDatabaseSession } =
                await prepareChange(operation);

            await connection.withTransaction(async ctx => {
                await expect(
                    connection.withTransaction(ctx, async innerCtx => {
                        await change(innerCtx);
                        throw new Error('Roll back to the savepoint');
                    }),
                ).rejects.toThrow('Roll back to the savepoint');
                expect(testSessionCache.get(token)!.activeOrderId).toBe(session.activeOrderId);
            });

            expect((await readDatabaseSession()).activeOrderId).toBe(session.activeOrderId);
            expect((await service.getSessionFromToken(token))!.activeOrderId).toBe(session.activeOrderId);
        },
    );

    it('allows a payment retry after the checkout transaction rolls back', async () => {
        const { service, connection, token, session, order, readDatabaseSession } =
            await prepareChange('unset');
        await shopClient.query(setCustomerDocument, {
            input: {
                firstName: 'Checkout',
                lastName: 'Retry',
                emailAddress: 'checkout-retry@example.com',
            },
        });
        const orderId = await proceedToArrangingPayment(shopClient);
        const paymentInput = { method: testSuccessfulPaymentMethod.code, metadata: {} };
        const unsetActiveOrder = service.unsetActiveOrder.bind(service);
        const failure = vi
            .spyOn(service, 'unsetActiveOrder')
            .mockImplementationOnce(async (ctx, cachedSession) => {
                await unsetActiveOrder(ctx, cachedSession);
                throw new Error('Fail after clearing the checkout session');
            });
        try {
            await expect(shopClient.query(addPaymentDocument, { input: paymentInput })).rejects.toThrow(
                'Fail after clearing the checkout session',
            );
            expect(failure).toHaveBeenCalledOnce();
        } finally {
            failure.mockRestore();
        }

        const rolledBackOrder = await connection.rawConnection.getRepository(Order).findOneOrFail({
            where: { id: order.id },
            relations: { payments: true },
        });
        expect(rolledBackOrder.state).toBe('ArrangingPayment');
        expect(rolledBackOrder.active).toBe(true);
        expect(rolledBackOrder.payments).toHaveLength(0);
        expect((await readDatabaseSession()).activeOrderId).toBe(session.activeOrderId);

        const { addPaymentToOrder } = await shopClient.query(addPaymentDocument, { input: paymentInput });
        expect(addPaymentToOrder).toMatchObject({ id: orderId, state: 'PaymentSettled' });
        const paidOrder = await connection.rawConnection.getRepository(Order).findOneOrFail({
            where: { id: order.id },
            relations: { payments: true },
        });
        expect(paidOrder.active).toBe(false);
        expect(paidOrder.payments).toHaveLength(1);
        expect((await readDatabaseSession()).activeOrderId).toBeNull();
        expect((await service.getSessionFromToken(token))!.activeOrderId).toBeNull();
    });
});
