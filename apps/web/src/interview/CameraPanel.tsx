import { Button } from "../components/ui/button";
import type { useCamera } from "./useCamera";

export function CameraPanel({ camera }: { camera: ReturnType<typeof useCamera> }) {
  const { stream, starting, status, hint, turnOn, turnOff } = camera;
  return (
    <div className="space-y-2 text-sm">
      {stream && (
        <div className="relative max-w-64">
          <video
            className="w-full -scale-x-100 rounded-lg border border-line"
            aria-label="Your camera"
            autoPlay
            muted
            playsInline
            ref={(video) => {
              if (video && video.srcObject !== stream) video.srcObject = stream;
            }}
          />
          {hint && !status && <p className="absolute inset-x-1 bottom-1 rounded-md bg-surface/90 px-2 py-1 text-center text-xs">{hint}</p>}
        </div>
      )}
      <Button className="border border-line bg-surface text-text" onClick={stream || starting ? turnOff : turnOn}>
        {stream || starting ? "Turn camera off" : "Turn on camera for eye contact and posture feedback"}
      </Button>
      <p className="text-xs text-muted">Optional. Video is analysed on your computer and is never recorded or sent anywhere. About 25 MB downloads the first time.</p>
      {status && (
        <p role="status" className="text-muted">
          {status}
        </p>
      )}
    </div>
  );
}
