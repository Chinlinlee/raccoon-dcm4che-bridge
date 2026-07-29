const {
    getNativePackageSpec,
    resolveNativeLibraryPath
} = require("../src/native-library");

describe("getNativePackageSpec", () => {
    test("returns win32 x64 package spec", () => {
        expect(getNativePackageSpec("win32", "x64")).toEqual({
            packageName: "raccoon-dcm4che-bridge-native-win32-x64",
            filename: "opencv_java.dll"
        });
    });

    test("returns linux arm64 package spec", () => {
        expect(getNativePackageSpec("linux", "arm64")).toEqual({
            packageName: "raccoon-dcm4che-bridge-native-linux-arm64",
            filename: "libopencv_java.so"
        });
    });

    test("returns null for unsupported platform", () => {
        expect(getNativePackageSpec("win32", "ia32")).toBeNull();
    });
});

describe("resolveNativeLibraryPath", () => {
    test("resolves installed native package for current platform", () => {
        if (process.platform !== "win32" || process.arch !== "x64") {
            return;
        }

        const resolvedPath = resolveNativeLibraryPath();

        expect(resolvedPath).toMatch(/opencv_java\.dll$/);
    });

    test("throws with install instructions when native package is missing", () => {
        const missingPackageResolver = () => {
            throw new Error("Cannot find module");
        };

        expect(() => resolveNativeLibraryPath("win32", "x64", missingPackageResolver)).toThrow(
            "OpenCV native library not found for win32/x64.\n" +
            "Install: npm install raccoon-dcm4che-bridge-native-win32-x64\n" +
            "Or reinstall: npm install raccoon-dcm4che-bridge"
        );
    });

    test("throws for unsupported platform", () => {
        expect(() => resolveNativeLibraryPath("win32", "ia32")).toThrow(
            "Unsupported platform: win32/ia32"
        );
    });
});
