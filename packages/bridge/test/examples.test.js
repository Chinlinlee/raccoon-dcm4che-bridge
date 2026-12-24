const fs = require("fs");
const os = require("os");
const path = require("path");

const { raccoonDcm4cheJavaLoader } = require("../src/index");

const DICOM_FILE = path.resolve(
    __dirname,
    "..",
    "example",
    "TCGA-AF-2687-01Z-00-DX1_im_2.dcm"
);

// JVM startup (and the first native decompress) can exceed the jest
// default 5s timeout, so give the hook and each conversion a generous one.
const TEST_TIMEOUT = 120000;

describe("examples against the real JVM", () => {
    let JDcm2Json;
    let DecompressFramesOutput;
    let DicomInputStream;
    let File;
    let ByteArrayOutputStream;
    let Dcm2JpgExecutor;
    let Dcm2JpgExecutor$Dcm2JpgOptions;

    let tmpDir;

    beforeAll(() => {
        raccoonDcm4cheJavaLoader();

        // Require the wrappers only after the JVM is up, mirroring the
        // examples (several wrappers resolve java classes at load time).
        ({ JDcm2Json } = require("../src/dcm2json"));
        ({ DecompressFramesOutput } = require("../src/wrapper/org/github/chinlinlee/dcm777/img/DecompressFramesOutput"));
        ({ File } = require("../src/wrapper/java/io/File"));
        ({ default: DicomInputStream } = require("../src/wrapper/org/dcm4che3/io/DicomInputStream"));
        ({ Dcm2JpgExecutor } = require("../src/wrapper/org/github/chinlinlee/dcm2jpg/Dcm2JpgExecutor"));
        ({ Dcm2JpgExecutor$Dcm2JpgOptions } = require("../src/wrapper/org/github/chinlinlee/dcm2jpg/Dcm2JpgExecutor$Dcm2JpgOptions"));
        ByteArrayOutputStream = require("java-bridge").importClass("java.io.ByteArrayOutputStream");
    }, TEST_TIMEOUT);

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "raccoon-dcm4che-bridge-examples-"));
    });

    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    test("dcm2json.example.js: converts the fixture DICOM to a dataset JSON object", async () => {
        const json = await JDcm2Json.get(DICOM_FILE);

        expect(json).not.toBeNull();
        expect(typeof json).toBe("object");
        expect(Array.isArray(json)).toBe(false);

        // Top-level dataset keys (hex tags) observed in this fixture's
        // output: file-meta / SOP / acquisition / patient / image tags.
        for (const tag of ["00020010", "00080016", "00080060", "00100010", "00100020", "00280010"]) {
            expect(json).toHaveProperty(tag);
            expect(typeof json[tag].vr).toBe("string");
        }
    }, TEST_TIMEOUT);

    test("decompressFrame.example.js: decompresses frame 0 to non-empty bytes", async () => {
        const dis = new DicomInputStream(new File(DICOM_FILE));
        const decompressor = new DecompressFramesOutput(dis, 0);
        const baos = new ByteArrayOutputStream();

        try {
            await decompressor.write(baos);

            /** @type { Buffer } */
            const bytes = await baos.toByteArray();

            expect(bytes.length).toBeGreaterThan(0);
        } finally {
            await baos.close();
            await dis.close();
            await decompressor.close();
        }
    }, TEST_TIMEOUT);

    test("dcm2jpeg.example.js: converts the fixture DICOM to a non-empty JPEG in the temp dir", async () => {
        const opt = new Dcm2JpgExecutor$Dcm2JpgOptions();
        opt.frameNumber = 1;
        opt.format = "jpeg";
        opt.jpgQuality = 0.8;

        const outputPath = path.join(tmpDir, "output.jpg");
        const status = await Dcm2JpgExecutor.convertDcmToJpgFromFilename(
            DICOM_FILE,
            outputPath,
            opt
        );

        expect(status).not.toBeNull();
        expect(typeof status.message).toBe("string");
        expect(status.message.length).toBeGreaterThan(0);

        expect(fs.existsSync(outputPath)).toBe(true);
        expect(fs.statSync(outputPath).size).toBeGreaterThan(0);
    }, TEST_TIMEOUT);
});
