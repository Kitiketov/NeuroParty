import sharp from "sharp";

const size = 480;

export async function encodeChainGif(paths: string[]) {
  const frames: Buffer[] = [];
  for (const path of paths) {
    frames.push(
      await sharp(path)
        .resize(size, size, { fit: "contain", background: "#211448" })
        .flatten({ background: "#211448" })
        .removeAlpha()
        .raw()
        .toBuffer(),
    );
  }
  return sharp(Buffer.concat(frames), {
    raw: {
      width: size,
      height: size * frames.length,
      pageHeight: size,
      channels: 3,
    },
  })
    .gif({
      loop: 0,
      delay: frames.map((_, index) =>
        index === frames.length - 1 ? 2400 : 1400,
      ),
      keepDuplicateFrames: true,
      effort: 3,
    })
    .toBuffer();
}
