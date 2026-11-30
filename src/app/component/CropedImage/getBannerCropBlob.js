import { createImage } from "./getCroppedImg";

const BANNER_WIDTH = 1920;
const BANNER_HEIGHT = 1080;

export default async function getBannerCropBlob(imageSrc, pixelCrop) {
    const image = await createImage(imageSrc);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to prepare the cropped banner image");

    canvas.width = BANNER_WIDTH;
    canvas.height = BANNER_HEIGHT;
    context.imageSmoothingQuality = "high";
    context.drawImage(
        image,
        pixelCrop.x,
        pixelCrop.y,
        pixelCrop.width,
        pixelCrop.height,
        0,
        0,
        BANNER_WIDTH,
        BANNER_HEIGHT
    );

    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    reject(new Error("Unable to create the cropped banner image"));
                    return;
                }
                resolve(blob);
            },
            "image/jpeg",
            0.88
        );
    });
}
