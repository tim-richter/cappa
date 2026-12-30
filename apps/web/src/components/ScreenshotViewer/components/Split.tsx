import type { ChangedScreenshot } from "@cappa/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { getPixelRatios } from "../pixelRatio";
import { CssSizedImage, InspectableImage } from "./Inspect";

const KEYBOARD_STEP = 5;

const clampPosition = (position: number) =>
  Math.max(0, Math.min(100, position));

/** The position a key moves the divider to, or null for any other key. */
const positionForKey = (key: string, current: number): number | null => {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return clampPosition(current + KEYBOARD_STEP);
    case "ArrowLeft":
    case "ArrowDown":
      return clampPosition(current - KEYBOARD_STEP);
    case "Home":
      return 0;
    case "End":
      return 100;
    default:
      return null;
  }
};

interface SplitProps {
  screenshot: ChangedScreenshot;
}

export const Split = ({ screenshot }: SplitProps) => {
  const [splitPosition, setSplitPosition] = useState(50); // Percentage from left
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const ratios = getPixelRatios(screenshot);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    setIsDragging(true);
    e.preventDefault();
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      setSplitPosition(clampPosition((x / rect.width) * 100));
    },
    [isDragging],
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const position = positionForKey(e.key, splitPosition);
    if (position === null) return;

    // Also tells the viewer's own arrow-key navigation the key is taken.
    e.preventDefault();
    setSplitPosition(position);
  };

  // Add global mouse event listeners when dragging
  useEffect(() => {
    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    } else {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  return (
    <div className="grid h-full">
      <div className="space-y-4">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
          Split View
        </h3>
        <div className="bg-muted rounded-lg p-4 min-h-[400px] flex items-center justify-center overflow-auto">
          {screenshot.expectedPath && screenshot.actualPath ? (
            <InspectableImage
              src={screenshot.expectedPath}
              alt="Before"
              pixelRatio={ratios.expected}
              className="block max-w-full h-full"
              wrapperRef={containerRef}
              wrapperClassName="rounded border border-border"
            >
              {/* After image (right side) */}
              <div
                className="absolute top-0 left-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPosition}% 0 0)` }}
              >
                <CssSizedImage
                  src={screenshot.actualPath}
                  alt="After"
                  pixelRatio={ratios.actual}
                  className="block max-w-full h-full"
                />
              </div>

              {/* Divider line */}
              <button
                className="absolute top-0 bottom-0 w-8 cursor-col-resize z-10 border-0 p-0 -translate-x-1/2"
                style={{ left: `${splitPosition}%` }}
                onMouseDown={handleMouseDown}
                onKeyDown={handleKeyDown}
                role="slider"
                aria-label="Split position"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(splitPosition)}
                type="button"
              >
                {/* Visual line */}
                <div className="absolute top-0 bottom-0 left-1/2 w-1 bg-primary -translate-x-1/2"></div>
                {/* Drag handle */}
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-3 h-3 bg-primary rounded-full border-2 border-white shadow-lg"></div>
              </button>
            </InspectableImage>
          ) : (
            <div className="text-muted-foreground">
              {!screenshot.expectedPath && !screenshot.actualPath
                ? "No images available"
                : !screenshot.actualPath
                  ? "No after image available"
                  : "No before image available"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
