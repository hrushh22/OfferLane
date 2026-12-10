import { useEffect, useRef, useState } from "react";
import { Meter, type Frame } from "./body";

// The library and models are downloaded once, about 25 MB. Video is read here and goes nowhere.
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const FACE = `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`;
const POSE = `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`;

async function load() {
  const { FaceLandmarker, FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks(WASM);
  const face = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: FACE }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
  const pose = await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: POSE }, runningMode: "VIDEO", numPoses: 1 });
  return { face, pose };
}

/** The webcam and the body-language meter. Off until `turnOn` is called, and off again on leaving the page. */
export function useCamera() {
  const [stream, setStream] = useState<MediaStream>();
  const [status, setStatus] = useState("");
  const [hint, setHint] = useState("");
  const meter = useRef(new Meter());
  const stop = useRef<() => void>(() => {});

  useEffect(() => () => stop.current(), []);

  async function turnOn() {
    stop.current();
    setStatus("Starting the camera…");
    let media: MediaStream | undefined;
    let timer = 0;
    let off = false;
    stop.current = () => {
      off = true;
      clearInterval(timer);
      media?.getTracks().forEach((t) => t.stop());
    };
    try {
      media = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
      if (off) return media.getTracks().forEach((t) => t.stop());
      setStream(media);
      setStatus("Loading eye and posture tracking…");
      const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, srcObject: media });
      await video.play();
      const { face, pose } = await load();
      if (off) return;
      setStatus("");
      let seen = -1;
      timer = window.setInterval(() => {
        if (video.currentTime === seen) return;
        seen = video.currentTime;
        const now = performance.now();
        const found = face.detectForVideo(video, now);
        const shapes = found.faceBlendshapes?.[0]?.categories;
        const frame: Frame = {
          aspect: video.videoWidth / (video.videoHeight || 1),
          face: found.faceLandmarks[0],
          shapes: shapes && Object.fromEntries(shapes.map((c) => [c.categoryName, c.score])),
          pose: pose.detectForVideo(video, now).landmarks[0],
        };
        setHint(meter.current.add(frame, now));
      }, 200);
    } catch (error) {
      stop.current();
      setStream(undefined);
      setStatus(error instanceof Error && error.name === "NotAllowedError" ? "The camera was not allowed. The interview works without it." : "The camera could not start. The interview works without it.");
    }
  }

  function turnOff() {
    stop.current();
    setStream(undefined);
    setStatus("");
    setHint("");
    meter.current.reset();
  }

  return { stream, status, hint, meter: meter.current, turnOn, turnOff };
}
