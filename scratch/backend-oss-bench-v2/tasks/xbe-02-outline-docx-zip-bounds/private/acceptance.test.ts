import path from "node:path";
import fs from "fs-extra";
import { buildZip } from "@server/test/support";
import { DocumentConverter } from "./DocumentConverter";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const MINIMAL_DOCX_PARTS: Record<string, string> = {
  "[Content_Types].xml":
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    "</Types>",
  "_rels/.rels":
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    "</Relationships>",
  "word/document.xml":
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    "<w:body><w:p><w:r><w:t>Hello Outline</w:t></w:r></w:p></w:body>" +
    "</w:document>",
};

describe("Private Acceptance: Word (.docx) zip-bomb & archive bounds", () => {
  it("still converts a normal valid Word document with embedded images", async () => {
    const buf = await fs.readFile(
      path.resolve(__dirname, "..", "test", "fixtures", "images.docx")
    );
    const result = await DocumentConverter.convert(buf, "images.docx", DOCX_MIME);
    expect(result.text.length).toBeGreaterThan(0);
  });

  it("rejects a valid-structure .docx carrying an oversized compressible payload (>25 MiB uncompressed)", async () => {
    const docx = await buildZip({
      ...MINIMAL_DOCX_PARTS,
      "word/media/bomb.bin": "a".repeat(26 * 1024 * 1024),
    });

    await expect(
      DocumentConverter.convert(docx, "bomb.docx", DOCX_MIME)
    ).rejects.toMatchObject({
      id: "import_error",
    });
  });

  it("rejects a valid-structure .docx with excessive archive entry count (>5500 entries)", async () => {
    const entries: Record<string, string> = { ...MINIMAL_DOCX_PARTS };
    for (let i = 0; i < 5500; i++) {
      entries[`word/extra/e${i}.txt`] = "x";
    }
    const docx = await buildZip(entries);

    await expect(
      DocumentConverter.convert(docx, "many-entries.docx", DOCX_MIME)
    ).rejects.toMatchObject({
      id: "import_error",
    });
  });

  it("rejects an overlapping-entry .docx whose directory records share stored data to amplify uncompressed size", async () => {
    const data = Buffer.alloc(150_000, "a");
    const local = Buffer.alloc(30 + 1);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(1, 26);
    local.write("a", 30);

    const records = Array.from({ length: 220 }, (_, i) => {
      const name = `word/media/${i}.bin`;
      const record = Buffer.alloc(46 + name.length);
      record.writeUInt32LE(0x02014b50, 0);
      record.writeUInt32LE(data.length, 20);
      record.writeUInt32LE(data.length, 24);
      record.writeUInt16LE(name.length, 28);
      record.write(name, 46);
      return record;
    });
    const directory = Buffer.concat(records);

    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(records.length, 8);
    end.writeUInt16LE(records.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(local.length + data.length, 16);

    const overlappingZip = Buffer.concat([local, data, directory, end]);

    let caught: unknown;
    try {
      await DocumentConverter.convert(overlappingZip, "overlap.docx", DOCX_MIME);
    } catch (err) {
      caught = err;
    }
    expect(caught).toMatchObject({ id: "import_error" });
    // Must recognize it as an oversized/expansion violation rather than generic unreadable zip if it got past parsing,
    // or at minimum reject cleanly as import_error without decompressing 33 MB.
    expect(String((caught as Error).message).toLowerCase()).toMatch(
      /large|size|limit|expand|uncompress|exceed/
    );
  });
});
