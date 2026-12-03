import { FIGURE_COLORS } from '../figures/colors';
import { figureType } from '../figures';
import type { FigureData, SceneController } from '../state/types';
export function FigureColorPicker({
  figure,
  controller,
}: {
  figure: FigureData;
  controller: SceneController;
}) {
  const type = figureType(figure.type);
  const colors = FIGURE_COLORS.filter((color) => color.hex === null || !type.hiddenColors?.includes(color.hex));
  const colorName = (hex: number | null) =>
    hex === null
      ? type.defaultColorName
      : FIGURE_COLORS.find((c) => c.hex === hex)!.name;
  return (
    <div className="color-grid" role="group" aria-label="Farbe wählen">
      {colors.map((color) => (
        <button
          key={color.name}
          type="button"
          className="color-opt"
          title={colorName(color.hex)}
          aria-pressed={figure.woodColor === color.hex}
          style={{ backgroundImage: `url(${controller.getPreview(figure.type, color.hex)})` }}
          onClick={() => controller.setColor(figure.id, color.hex)}
        >
          {colorName(color.hex)}
        </button>
      ))}
    </div>
  );
}
