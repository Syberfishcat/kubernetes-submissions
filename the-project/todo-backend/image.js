import fs from "node:fs/promises";
import path from "node:path";

// A random image, cached on the PersistentVolume so it survives restarts.
// When it is older than IMAGE_MAX_AGE, it is served one last time
// while a new one is downloaded in the background.

const IMAGE_URL = process.env.IMAGE_URL;
const IMAGE_DIR = process.env.IMAGE_DIR;
const IMAGE_MAX_AGE_MS = Number(process.env.IMAGE_MAX_AGE) * 1000;
const IMAGE_PATH = path.join(IMAGE_DIR, "image.jpg");

let downloadInProgress = null;

async function downloadImage() {
  const response = await fetch(IMAGE_URL, {
    headers: { "User-Agent": "todo-backend" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`Image download failed with HTTP ${response.status}`);
  }
  const image = Buffer.from(await response.arrayBuffer());

  // Write to a temporary file first, then rename: readers never see half an image
  await fs.mkdir(IMAGE_DIR, { recursive: true });
  await fs.writeFile(`${IMAGE_PATH}.tmp`, image);
  await fs.rename(`${IMAGE_PATH}.tmp`, IMAGE_PATH);
  console.log("Downloaded a new image");
}

// Several requests may ask for a new image at once: download it only once
function downloadImageOnce() {
  if (!downloadInProgress) {
    downloadInProgress = downloadImage().finally(() => {
      downloadInProgress = null;
    });
  }
  return downloadInProgress;
}

async function imageAgeMs() {
  try {
    const stats = await fs.stat(IMAGE_PATH);
    return Date.now() - stats.mtimeMs;
  } catch {
    return null; // no image yet
  }
}

export async function getImage() {
  const age = await imageAgeMs();

  if (age === null) {
    await downloadImageOnce();
  } else if (age > IMAGE_MAX_AGE_MS) {
    downloadImageOnce().catch((error) => {
      console.log(`Could not refresh the image: ${error.message}`);
    });
  }

  return fs.readFile(IMAGE_PATH);
}
