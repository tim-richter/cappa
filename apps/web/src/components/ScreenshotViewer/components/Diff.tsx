import type { InterpretResult } from "@cappa/core/internal";
import type { ChangedScreenshot } from "@cappa/protocol";
import { useState } from "react";
import { getPixelRatios } from "../pixelRatio";
import { InspectableImage } from "./Inspect";
import {
  DiffRegionsOverlay,
  InterpretationSummary,
  RegionList,
} from "./Interpretation";

interface DiffProps {
  screenshot: ChangedScreenshot;
}

export const Diff = ({ screenshot }: DiffProps) => {
  // The protocol carries the interpretation opaquely: its shape belongs to the
  // diff engine, so pinning it in the wire contract would make every engine
  // upgrade a breaking protocol change. This is the only place the UI renders
  // it, so this is the only place that narrows it.
  const interpretation = screenshot.diffMeta?.interpretation as
    | InterpretResult
    | undefined;
  const hasRegions = !!interpretation && interpretation.regions.length > 0;
  const [activeRegion, setActiveRegion] = useState<number | null>(null);

  return (
    <div className="flex flex-col h-full gap-4">
      <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
        Visual Differences
      </h3>

      {interpretation && (
        <InterpretationSummary interpretation={interpretation} />
      )}

      <div className="flex-1 flex gap-4 min-h-0">
        <div className="flex-1 bg-muted rounded-lg p-4 min-h-[400px] flex items-center justify-center overflow-hidden">
          {screenshot.diffPath ? (
            <InspectableImage
              src={screenshot.diffPath}
              alt="Differences"
              pixelRatio={getPixelRatios(screenshot).diff}
              className="block max-w-full max-h-full object-contain"
            >
              {interpretation && (
                <DiffRegionsOverlay
                  interpretation={interpretation}
                  activeRegion={activeRegion}
                  onHoverRegion={setActiveRegion}
                />
              )}
            </InspectableImage>
          ) : (
            <div className="text-muted-foreground">No diff image available</div>
          )}
        </div>

        {hasRegions && (
          <RegionList
            interpretation={interpretation}
            activeRegion={activeRegion}
            onHoverRegion={setActiveRegion}
          />
        )}
      </div>
    </div>
  );
};
