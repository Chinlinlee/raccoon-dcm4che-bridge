/** @type {Record<string, { packageName: string, filename: string }>} */
const PLATFORM_NATIVE_PACKAGES = {
    "win32-x64": {
        packageName: "raccoon-dcm4che-bridge-native-win32-x64",
        filename: "opencv_java.dll"
    },
    "linux-x64": {
        packageName: "raccoon-dcm4che-bridge-native-linux-x64",
        filename: "libopencv_java.so"
    },
    "linux-arm64": {
        packageName: "raccoon-dcm4che-bridge-native-linux-arm64",
        filename: "libopencv_java.so"
    },
    "darwin-x64": {
        packageName: "raccoon-dcm4che-bridge-native-darwin-x64",
        filename: "libopencv_java.dylib"
    },
    "darwin-arm64": {
        packageName: "raccoon-dcm4che-bridge-native-darwin-arm64",
        filename: "libopencv_java.dylib"
    }
};

/**
 * @param {NodeJS.Platform} platform
 * @param {NodeJS.Architecture} arch
 * @returns {{ packageName: string, filename: string } | null}
 */
function getNativePackageSpec(platform, arch) {
    return PLATFORM_NATIVE_PACKAGES[`${platform}-${arch}`] ?? null;
}

/**
 * @param {NodeJS.Platform} [platform]
 * @param {NodeJS.Architecture} [arch]
 * @param {(request: string) => string} [resolveModule]
 * @returns {string}
 */
function resolveNativeLibraryPath(
    platform = process.platform,
    arch = process.arch,
    resolveModule = require.resolve
) {
    const spec = getNativePackageSpec(platform, arch);

    if (!spec) {
        throw new Error(`Unsupported platform: ${platform}/${arch}`);
    }

    try {
        return resolveModule(`${spec.packageName}/${spec.filename}`);
    } catch {
        throw new Error(
            `OpenCV native library not found for ${platform}/${arch}.\n` +
            `Install: npm install ${spec.packageName}\n` +
            "Or reinstall: npm install raccoon-dcm4che-bridge"
        );
    }
}

module.exports = {
    getNativePackageSpec,
    resolveNativeLibraryPath
};
