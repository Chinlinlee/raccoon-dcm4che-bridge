# raccoon-dcm4che-bridge

Enable most functions of [dcm4che](https://github.com/dcm4che/dcm4che) in Node.js using [java-bridge](https://www.npmjs.com/package/java-bridge).

## Install

```bash
npm install raccoon-dcm4che-bridge
```

## Platform native libraries (OpenCV)

Image-related features (for example `dcm2img`) depend on OpenCV. Starting from `0.8.0`, OpenCV binaries are published as **optional platform packages** instead of being bundled in the main package.

When you install `raccoon-dcm4che-bridge`, npm automatically installs the native package that matches your OS and CPU. You do not need a separate install step in normal use.

| Platform | Package |
|----------|---------|
| Windows x64 | `raccoon-dcm4che-bridge-native-win32-x64` |
| Linux x64 | `raccoon-dcm4che-bridge-native-linux-x64` |
| Linux arm64 | `raccoon-dcm4che-bridge-native-linux-arm64` |
| macOS x64 | `raccoon-dcm4che-bridge-native-darwin-x64` |
| macOS arm64 | `raccoon-dcm4che-bridge-native-darwin-arm64` |

### Manual install

If the native package is missing (for example after `npm install --omit=optional`), install the package for your platform:

```bash
# Windows x64 example
npm install raccoon-dcm4che-bridge-native-win32-x64
```

Or reinstall the main package:

```bash
npm install raccoon-dcm4che-bridge
```

### Custom native library path

To use your own OpenCV binary, pass `-Djava.library.path=...` in `jvmOptions.opts` when calling `raccoonDcm4cheJavaLoader`. This skips the optional native package lookup.

## Usage

```js
const { raccoonDcm4cheJavaLoader } = require("raccoon-dcm4che-bridge");

raccoonDcm4cheJavaLoader();
```

See [`packages/bridge/example/`](packages/bridge/example/) for more examples.

## Development (monorepo)

This repository is a pnpm workspace. The main package lives in `packages/bridge/`, and platform native binaries live in `packages/native-*`.

```bash
pnpm install
pnpm test
```

Publishing uses [Changesets](https://github.com/changesets/changesets):

```bash
pnpm changeset
pnpm version-packages
pnpm publish-packages
```
