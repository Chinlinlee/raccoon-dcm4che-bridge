const java = require('java-bridge');
const glob = require("glob");
const path = require("path");

let jvmInitialized = false;
let javaInstance = null;


/**
 * 
 * @param {import("java-bridge").JVMOptions} jvmOptions 
 * @returns 
 */
module.exports.raccoonDcm4cheJavaLoader = function(jvmOptions={}) {
    if (jvmInitialized) {
        return javaInstance;
    }

    let imageApiOpts = ["--add-opens=java.desktop/javax.imageio.stream=ALL-UNNAMED", "--add-opens=java.base/java.io=ALL-UNNAMED"];
    const hasCustomNativeLibraryPath = Array.isArray(jvmOptions.opts) && jvmOptions.opts.some(
        option => option.startsWith("-Djava.library.path=")
    );
    const nativeLibraryFilename = {
        darwin: "libopencv_java.dylib",
        linux: "libopencv_java.so",
        win32: "opencv_java.dll"
    }[process.platform];

    try {
        java.ensureJvm({
            ...jvmOptions,
            opts: Array.isArray(jvmOptions.opts) ? [
                ...jvmOptions.opts, ...imageApiOpts
            ]: imageApiOpts
        });
    
        let jarFiles = glob.sync("**/*.jar", {
            cwd: path.join(__dirname, "./javaNode"),
            absolute: true
        });
        
        java.appendClasspath(jarFiles);

        if (!hasCustomNativeLibraryPath && nativeLibraryFilename) {
            const NativeLibrary = java.importClass(
                "org.weasis.opencv.natives.NativeLibrary"
            );
            const nativeLibraryPath = path.join(
                __dirname,
                "./javaNode/dcm4chee/lib",
                NativeLibrary.getNativeLibSpecificationSync(),
                nativeLibraryFilename
            );

            const Paths = java.importClass("java.nio.file.Paths");
            NativeLibrary.loadLibraryFromAbsolutePathSync(
                Paths.getSync(nativeLibraryPath, [])
            );
        }

        javaInstance = java;
        jvmInitialized = true;
        
        return java;
    } catch (error) {
        console.error(error);
        throw error;
    }
}

module.exports.isJvmInitialized = function () {
    return jvmInitialized;
};
module.exports.resetJvmState = function() {
    jvmInitialized = false;
    javaInstance = null;
}