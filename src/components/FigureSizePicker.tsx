import {
  FIGURE_SIZE_MIN,
  FIGURE_SIZE_MAX,
  formatFigureSize,
} from '../figures/size';
import type { FigureData, SceneController } from '../state/types';
export function FigureSizePicker({
  figure,
  controller,
}: {
  figure: FigureData;
  controller: SceneController;
}) {
  const label = formatFigureSize(figure.size);
  const id = `figure-size-${figure.id}`;
  return (
    <div className="size-picker">
      <label className="size-label" htmlFor={id}>
        <span className="sr-only">Größe</span><output htmlFor={id}>{label}</output>
      </label>
      <input
        type="range"
        id={id}
        className="size-slider"
        min={FIGURE_SIZE_MIN}
        max={FIGURE_SIZE_MAX}
        step="any"
        value={figure.size}
        aria-valuetext={label}
        onChange={(event) =>
          controller.setSize(figure.id, Number(event.target.value))
        }
      />
      <div className="size-limits">
        <span>0,5×</span>
        <span>2×</span>
      </div>
    </div>
  );
}
