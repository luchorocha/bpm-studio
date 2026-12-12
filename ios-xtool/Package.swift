// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "bpm-studio",
    platforms: [
        .iOS(.v17),
        .macOS(.v14),
    ],
    products: [
        // An xtool project should contain exactly one library product,
        // representing the main app.
        .library(
            name: "bpm_studio",
            targets: ["bpm_studio"]
        ),
    ],
    targets: [
        .target(
            name: "bpm_studio"
        ),
    ]
)
