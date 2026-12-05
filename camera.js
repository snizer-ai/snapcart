(function (global) {
  const MAX_DIMENSION = 720;
  const JPEG_QUALITY = 0.82;

  function compressImageFromElement(source, width, height) {
    let targetW = width;
    let targetH = height;
    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      if (width >= height) {
        targetW = MAX_DIMENSION;
        targetH = Math.round((height / width) * MAX_DIMENSION);
      } else {
        targetH = MAX_DIMENSION;
        targetW = Math.round((width / height) * MAX_DIMENSION);
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    // Try WebP if supported, otherwise JPEG
    let dataUrl = canvas.toDataURL("image/webp", JPEG_QUALITY);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    }
    return dataUrl;
  }

  function processImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Please select an image file."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid or unsupported image."));
        img.onload = () => {
          try {
            const compressed = compressImageFromElement(
              img,
              img.naturalWidth || img.width,
              img.naturalHeight || img.height
            );
            resolve(compressed);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  class LiveCameraController {
    constructor(videoEl) {
      this.videoEl = videoEl;
      this.stream = null;
      this.facingMode = "environment";
    }

    isSupported() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    }

    async start() {
      this.stop();
      if (!this.isSupported()) {
        throw new Error(
          "Live webcam requires localhost or HTTPS. You can still use 'Take / Upload Photo' or paste/drop an image!"
        );
      }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: this.facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 }
          },
          audio: false
        });
        this.videoEl.srcObject = this.stream;
        await this.videoEl.play();
      } catch (err) {
        this.stop();
        if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
          throw new Error("Camera permission was denied. Allow camera access or use 'Take / Upload Photo'.");
        }
        if (err && err.name === "NotFoundError") {
          throw new Error("No camera detected on this device. Use 'Take / Upload Photo' instead.");
        }
        throw new Error("Could not start live camera. Use 'Take / Upload Photo' or drag & drop an image.");
      }
    }

    async flip() {
      this.facingMode = this.facingMode === "environment" ? "user" : "environment";
      await this.start();
    }

    captureDataUrl() {
      if (!this.stream || !this.videoEl.videoWidth) {
        throw new Error("Camera frame is not ready yet.");
      }
      return compressImageFromElement(
        this.videoEl,
        this.videoEl.videoWidth,
        this.videoEl.videoHeight
      );
    }

    stop() {
      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }
      if (this.videoEl) {
        this.videoEl.srcObject = null;
      }
    }
  }

  global.SnapCartCamera = {
    processImageFile,
    LiveCameraController
  };
})(window);
