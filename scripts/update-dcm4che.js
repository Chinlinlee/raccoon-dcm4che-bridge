#!/usr/bin/env node
/**
 * Automated dcm4che version update (spec issue #3, plan issue #4).
 *
 * Detects the latest dcm4che release, and when it differs from the version
 * pinned in dcm777/pom.xml (or always, with --force):
 *   1. bumps the parent version in dcm777/pom.xml + dcm777-aggregator/pom.xml
 *   2. builds both Maven projects (aggregator reproduces the lib jar set,
 *      dcm777 builds its own jar)
 *   3. stages a replacement for packages/bridge/src/javaNode/dcm4chee/lib
 *      (weasis-dicom-tools is trimmed to the -bridge variant; the
 *      Maven-unavailable dcm2jpg jar is preserved; qrscp jars keep their
 *      subdirectory)
 *   4. swaps the staged lib in (previous lib kept as backup for rollback)
 *   5. regenerates definitions via java-code-generator/index.js
 *   6. writes a minor changeset (only when the version actually changed)
 *
 * Any failing step restores the poms and the previous lib, then exits 1.
 * Verification (tests) is the caller's job — the GitHub Actions workflow
 * runs this script and only opens a PR when everything afterwards passes.
 *
 * Version detection reads <release> from the dcm4che.org Maven metadata:
 * org.dcm4che artifacts return 404 on Maven Central (verified 2026-12-24),
 * so Central cannot be the detection or resolution source for them.
 *
 * Usage:
 *   node scripts/update-dcm4che.js [--dry-run] [--force]
 *   pnpm update:dcm4che [-- --dry-run|--force]
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const DCM777_POM = path.join(ROOT, "dcm777", "pom.xml");
const AGGREGATOR_POM = path.join(ROOT, "dcm777-aggregator", "pom.xml");
const LIB_DIR = path.join(ROOT, "packages", "bridge", "src", "javaNode", "dcm4chee", "lib");
const GENERATOR = path.join(ROOT, "java-code-generator", "index.js");
const WRAPPER_DIR = path.join(ROOT, "packages", "bridge", "src", "wrapper");
const METADATA_URL = "https://www.dcm4che.org/maven2/org/dcm4che/dcm4che-parent/maven-metadata.xml";
const PACKAGES = [
    "raccoon-dcm4che-bridge",
    "raccoon-dcm4che-bridge-native-win32-x64",
    "raccoon-dcm4che-bridge-native-linux-x64",
    "raccoon-dcm4che-bridge-native-linux-arm64",
    "raccoon-dcm4che-bridge-native-darwin-x64",
    "raccoon-dcm4che-bridge-native-darwin-arm64"
];
// Packages inside the published weasis-dicom-tools jar that duplicate
// dcm4che jars already on the classpath; the shipped "-bridge" variant
// excludes them (verified against the current lib jar).
const WEASIS_TRIM_PREFIXES = ["org/dcm4che3/imageio/codec/", "org/dcm4che3/tool/common/"];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");
const versionArg = (args.find((a) => a.startsWith("--version=")) || "").slice("--version=".length) || null;
if (args.includes("--help") || args.includes("-h")) {
    console.log("Usage: node scripts/update-dcm4che.js [--dry-run] [--force] [--version=<x.y.z>]");
    process.exit(0);
}

let currentStep = "startup";

function fail(message) {
    throw new Error(message);
}

function run(command, commandArgs, options = {}) {
    // mvn is a .cmd shim on Windows; spawning it directly from Node hangs,
    // so route it through cmd.exe there. POSIX runners use mvn directly.
    let file = command;
    let argv = commandArgs;
    if (process.platform === "win32" && command === "mvn") {
        file = "cmd.exe";
        argv = ["/c", command, ...commandArgs];
    }
    const result = spawnSync(file, argv, { stdio: "inherit", cwd: ROOT, ...options });
    if (result.error) {
        fail(`${currentStep}: failed to launch ${command}: ${result.error.message}`);
    }
    if (result.status !== 0) {
        fail(`${currentStep}: ${command} exited with status ${result.status}`);
    }
    return result;
}

function jarToolPath() {
    if (process.env.JAVA_HOME) {
        const candidate = path.join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? "jar.exe" : "jar");
        if (fs.existsSync(candidate)) return candidate;
    }
    return "jar";
}

function readCurrentVersion() {
    const pom = fs.readFileSync(DCM777_POM, "utf-8");
    const match = pom.match(/<artifactId>dcm4che-parent<\/artifactId>\s*(?:<groupId>[^<]+<\/groupId>\s*)?<version>([^<]+)<\/version>/);
    if (!match) fail(`cannot find dcm4che-parent version in ${DCM777_POM}`);
    return match[1].trim();
}

function fetchLatestVersion() {
    return new Promise((resolve, reject) => {
        https.get(METADATA_URL, (res) => {
            if (res.statusCode !== 200) {
                reject(new Error(`metadata request failed with HTTP ${res.statusCode}`));
                return;
            }
            let body = "";
            res.setEncoding("utf-8");
            res.on("data", (chunk) => { body += chunk; });
            res.on("end", () => {
                const match = body.match(/<release>([^<]+)<\/release>/);
                if (!match) {
                    reject(new Error("no <release> version in dcm4che metadata"));
                    return;
                }
                resolve(match[1].trim());
            });
        }).on("error", reject);
    });
}

function compareVersions(a, b) {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] || 0) - (pb[i] || 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

function bumpPoms(fromVersion, toVersion, originals) {
    const dcm777Pom = fs.readFileSync(DCM777_POM, "utf-8");
    originals.set(DCM777_POM, dcm777Pom);
    const bumped = dcm777Pom.replace(
        /(<artifactId>dcm4che-parent<\/artifactId>\s*(?:<groupId>[^<]+<\/groupId>\s*)?<version>)[^<]+(<\/version>)/,
        `$1${toVersion}$2`
    );
    if (bumped === dcm777Pom) fail(`cannot bump dcm4che-parent version in ${DCM777_POM}`);
    fs.writeFileSync(DCM777_POM, bumped);

    const aggregatorPom = fs.readFileSync(AGGREGATOR_POM, "utf-8");
    originals.set(AGGREGATOR_POM, aggregatorPom);
    // The aggregator pom pins the dcm4che version in its parent, its own
    // version, and the dcm4che.version property — all occurrences.
    if (!aggregatorPom.includes(fromVersion)) fail(`cannot find version ${fromVersion} in ${AGGREGATOR_POM}`);
    fs.writeFileSync(AGGREGATOR_POM, aggregatorPom.split(fromVersion).join(toVersion));
}

/** Repack weasis-dicom-tools without the duplicated dcm4che packages. */
function trimWeasisJar(sourceJar, destJar, workDir) {
    const extractDir = path.join(workDir, "weasis-extract");
    fs.mkdirSync(extractDir, { recursive: true });
    const jar = jarToolPath();
    run(jar, ["xf", path.resolve(sourceJar)], { cwd: extractDir });
    for (const prefix of WEASIS_TRIM_PREFIXES) {
        fs.rmSync(path.join(extractDir, ...prefix.split("/")), { recursive: true, force: true });
    }
    run(jar, ["cf", path.resolve(destJar), "-C", extractDir, "."]);
}

function stageLib(newVersion, workDir) {
    const staging = path.join(workDir, "lib");
    const qrscp = path.join(staging, "qrscp");
    fs.mkdirSync(qrscp, { recursive: true });

    const aggregatorLib = path.join(ROOT, "dcm777-aggregator", "target", "lib");
    const dcm777Jar = path.join(ROOT, "dcm777", "target", `dcm777-${newVersion}.jar`);
    if (!fs.existsSync(aggregatorLib)) fail(`aggregator output missing: ${aggregatorLib}`);
    if (!fs.existsSync(dcm777Jar)) fail(`dcm777 build output missing: ${dcm777Jar}`);

    for (const entry of fs.readdirSync(aggregatorLib)) {
        if (!entry.endsWith(".jar")) continue;
        if (entry === `weasis-dicom-tools-${newVersion}.jar`) {
            trimWeasisJar(path.join(aggregatorLib, entry), path.join(staging, `weasis-dicom-tools-${newVersion}-bridge.jar`), workDir);
        } else if (entry === `dcm4che-tool-dcmqrscp-${newVersion}.jar`) {
            fs.copyFileSync(path.join(aggregatorLib, entry), path.join(qrscp, entry));
        } else {
            fs.copyFileSync(path.join(aggregatorLib, entry), path.join(staging, entry));
        }
    }
    fs.copyFileSync(dcm777Jar, path.join(qrscp, path.basename(dcm777Jar)));

    // dcm2jpg is not published to any probed Maven repository (Task 1
    // inventory); preserve whatever version lib currently ships.
    for (const entry of fs.readdirSync(LIB_DIR)) {
        if (/^dcm2jpg-.*\.jar$/.test(entry)) {
            fs.copyFileSync(path.join(LIB_DIR, entry), path.join(staging, entry));
            console.log(`preserved (not on Maven): ${entry}`);
        }
    }
    return staging;
}

function writeChangeset(newVersion) {
    const lines = PACKAGES.map((name) => `"${name}": minor`).join("\n");
    const content = `---\n${lines}\n---\n\nUpdate dcm4che to ${newVersion}: rebuild jars via Maven resolution, rebuild dcm777, regenerate definitions.\n`;
    const file = path.join(ROOT, ".changeset", `update-dcm4che-${newVersion}.md`);
    fs.writeFileSync(file, content);
    return file;
}

async function main() {
    currentStep = "detecting versions";
    const currentVersion = readCurrentVersion();
    const latestVersion = versionArg || await fetchLatestVersion();
    console.log(`current dcm4che: ${currentVersion}`);
    console.log(`${versionArg ? "pinned target:   " : "latest release:  "}${latestVersion}`);

    if (!/^\d+\.\d+\.\d+$/.test(latestVersion)) {
        fail(`latest version "${latestVersion}" is not a plain release version; refusing to proceed`);
    }
    const isNewer = compareVersions(latestVersion, currentVersion) > 0;
    if (!isNewer && !force) {
        console.log("already up to date; nothing to do");
        return;
    }
    if (dryRun) {
        console.log(`dry-run: would update ${currentVersion} -> ${latestVersion} (bump poms, Maven build, replace lib, regenerate definitions${isNewer ? ", write changeset" : ""})`);
        return;
    }
    if (!isNewer) console.log("force: rebuilding at the current version");

    // Same filesystem as the repo (and LIB_DIR) so the lib swap is a rename,
    // not a cross-device copy (EXDEV on multi-drive Windows setups).
    const workDir = fs.mkdtempSync(path.join(ROOT, ".update-dcm4che-"));
    const originals = new Map();
    let backupDir = null;
    let wrapperBackupDir = null;
    let changesetFile = null;
    try {
        if (isNewer) {
            currentStep = "bumping pom versions";
            bumpPoms(currentVersion, latestVersion, originals);
        }

        // -U: force update checks so a previously failed download
        // (*.lastUpdated) does not poison later runs on a cold cache.
        currentStep = "building dcm777-aggregator (Maven)";
        run("mvn", ["-f", path.join("dcm777-aggregator", "pom.xml"), "clean", "package", "-B", "-U"]);
        currentStep = "building dcm777 (Maven)";
        run("mvn", ["-f", path.join("dcm777", "pom.xml"), "clean", "package", "-B", "-U"]);

        currentStep = "staging replacement lib";
        const staging = stageLib(latestVersion, workDir);

        currentStep = "swapping lib";
        backupDir = path.join(workDir, "lib-backup");
        fs.renameSync(LIB_DIR, backupDir);
        try {
            fs.renameSync(staging, LIB_DIR);
        } catch (err) {
            fs.renameSync(backupDir, LIB_DIR);
            throw err;
        }

        currentStep = "regenerating definitions (java-code-generator)";
        wrapperBackupDir = path.join(workDir, "wrapper-backup");
        fs.cpSync(WRAPPER_DIR, wrapperBackupDir, { recursive: true });
        run(process.execPath, [GENERATOR]);

        if (isNewer) {
            currentStep = "writing changeset";
            changesetFile = writeChangeset(latestVersion);
        }
        console.log(`done: dcm4che ${currentVersion} -> ${latestVersion}`);
    } catch (err) {
        console.error(`update failed during "${currentStep}": ${err.message}`);
        if (backupDir && fs.existsSync(backupDir)) {
            fs.rmSync(LIB_DIR, { recursive: true, force: true });
            fs.renameSync(backupDir, LIB_DIR);
            console.error("previous lib restored");
        }
        if (wrapperBackupDir && fs.existsSync(wrapperBackupDir)) {
            fs.rmSync(WRAPPER_DIR, { recursive: true, force: true });
            fs.cpSync(wrapperBackupDir, WRAPPER_DIR, { recursive: true });
            console.error("previous wrapper definitions restored");
        }
        for (const [file, content] of originals) {
            fs.writeFileSync(file, content);
        }
        if (originals.size > 0) console.error("pom versions restored");
        if (changesetFile) fs.rmSync(changesetFile, { force: true });
        process.exit(1);
    } finally {
        fs.rmSync(workDir, { recursive: true, force: true });
    }
}

main().catch((err) => {
    console.error(`update failed during "${currentStep}": ${err.message}`);
    process.exit(1);
});
