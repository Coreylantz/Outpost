import { useRef, useState, type ReactNode } from "react";
import { stages, type Job, type Stage } from "@job-hunter/contracts";
import "../../styles/board.css";

type BoardProps = {
  jobs: Job[];
  renderCard: (job: Job) => ReactNode;
  onMove: (job: Job, stage: Stage) => void;
};

const primaryButton = 0;
const minimum = 1;
const normal = 100;
const zoomStep = 10;
const maximum = 200;
const cardType = "application/x-job-id";

export function Board({ jobs, renderCard, onMove }: BoardProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(normal);
  const [target, setTarget] = useState<Stage>();

  function reset(fit = false) {
    const frame = viewport.current;
    const content = lanes.current;
    if (!frame || !content) return;
    const fitZoom = Math.floor(
      normal *
        Math.min(
          frame.clientWidth / content.offsetWidth,
          frame.clientHeight / content.offsetHeight,
        ),
    );
    setZoom(fit ? Math.max(minimum, Math.min(normal, fitZoom)) : normal);
    frame.scrollLeft = frame.scrollTop = 0;
  }
  function pan(direction: "left" | "right" | "up" | "down") {
    const frame = viewport.current;
    if (!frame) return;
    if (direction === "left") frame.scrollLeft -= frame.clientWidth;
    if (direction === "right") frame.scrollLeft += frame.clientWidth;
    if (direction === "up") frame.scrollTop -= frame.clientHeight;
    if (direction === "down") frame.scrollTop += frame.clientHeight;
  }
  return (
    <>
      <div className="board-tools" role="group" aria-label="Board controls">
        <div>
          <button aria-label="Pan left" onClick={() => pan("left")}>
            ←
          </button>
          <button aria-label="Pan right" onClick={() => pan("right")}>
            →
          </button>
          <button aria-label="Pan up" onClick={() => pan("up")}>
            ↑
          </button>
          <button aria-label="Pan down" onClick={() => pan("down")}>
            ↓
          </button>
        </div>
        <div>
          <button
            aria-label="Zoom out"
            disabled={zoom <= zoomStep}
            onClick={() => setZoom(Math.max(zoomStep, zoom - zoomStep))}
          >
            −
          </button>
          <output>{zoom}%</output>
          <button
            aria-label="Zoom in"
            disabled={zoom >= maximum}
            onClick={() => setZoom(Math.min(maximum, zoom + zoomStep))}
          >
            +
          </button>
          <button onClick={() => reset(true)}>Fit</button>
          <button onClick={() => reset()}>Reset</button>
        </div>
      </div>
      <div
        ref={viewport}
        className="board-viewport"
        role="region"
        aria-label="Application board"
        tabIndex={0}
        onPointerDown={(event) => {
          if (
            event.pointerType === "mouse" &&
            event.button === primaryButton &&
            !(event.target as Element).closest("[draggable]")
          )
            event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (
            event.pointerType === "mouse" &&
            event.currentTarget.hasPointerCapture(event.pointerId)
          )
            event.currentTarget.scrollBy(-event.movementX, -event.movementY);
        }}
      >
        <div className="board-lanes" ref={lanes} style={{ zoom: zoom / normal }}>
          {stages.map((stage) => {
            const cards = jobs.filter((item) => item.stage === stage);
            return (
              <section
                key={stage}
                aria-label={stage}
                data-target={target === stage}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes(cardType)) return;
                  event.preventDefault();
                  setTarget(stage);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setTarget(undefined);
                  const id = event.dataTransfer.getData(cardType);
                  const item = jobs.find((job) => job.id === id);
                  if (item && item.stage !== stage) onMove(item, stage);
                }}
              >
                <h2>
                  {stage} <span>{cards.length}</span>
                </h2>
                {cards.map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(cardType, item.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setTarget(undefined)}
                  >
                    {renderCard(item)}
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
