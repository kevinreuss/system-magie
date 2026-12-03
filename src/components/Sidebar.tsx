import { useEffect, useRef, useState, type ReactNode } from 'react';
import { figureCategories, figureTypes, type FigureCategory, type FigureType } from '../figures';
import { FlyoutBranch } from './FlyoutBranch';
import type { SceneController, SceneState } from '../state/types';
import { FigureRow } from './FigureRow';

const figureTypeList = Object.keys(figureTypes) as FigureType[];
// Vorschaubilder aus tools/figure-icons.html, je Typ eine Datei <typ>.png.
const iconFiles = import.meta.glob<string>('../assets/figure-icons/*.png', { eager: true, import: 'default' });
const figureIcon = (type: FigureType) => iconFiles[`../assets/figure-icons/${type}.png`];

export function Sidebar({ state, controller, children }: {
  state: SceneState;
  controller: SceneController | null;
  children: ReactNode;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const addWrap = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  const selected = state.figures.find((figure) => figure.id === state.selectedFigureId);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!addWrap.current?.contains(target)) setAddOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  function addFigure(type: FigureType) {
    controller?.addFigure(type);
    setAddOpen(false);
    addButton.current?.focus();
  }
  return <>
    {children}
    {selected && controller && <aside id="sidebar" aria-label="Bearbeiten">
      <div className="sidebar-top">
        <div><div className="eyebrow">System Magie</div><h1>Bearbeiten</h1></div>
        <button type="button" id="sidebar-close" aria-label="Auswahl aufheben" onClick={() => controller.selectFigure(null)}>×</button>
      </div>
      <ul id="fig-list">
        <FigureRow key={selected.id} figure={selected} selected controller={controller} />
      </ul>
    </aside>}
    <div id="add-figure-wrap" ref={addWrap}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { setAddOpen(false); addButton.current?.focus(); }
      }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setAddOpen(false); }}>
      {addOpen && <div id="add-figure-options" className="cascade-panel" role="group" aria-label="Hinzufügen">
        <div className="add-heading">Hinzufügen</div>
        {(Object.keys(figureCategories) as FigureCategory[]).map((category, index) =>
          <FlyoutBranch key={category} label={figureCategories[category]} id={`${category}-options`}
            direction="left" disabled={!controller} buttonRef={index === 0 ? firstOption : undefined}
            panelClassName="icon-panel">
            <div className="icon-grid">
              {figureTypeList.filter((type) => figureTypes[type].category === category).map((type) =>
                <button type="button" key={type} data-figure-type={type} className="figure-icon-option"
                  title={figureTypes[type].name} aria-label={figureTypes[type].name}
                  onClick={() => addFigure(type)}><img src={figureIcon(type)} alt="" /></button>)}
            </div>
          </FlyoutBranch>)}
      </div>}
      <button type="button" id="add-figure" ref={addButton} aria-label="Hinzufügen"
        title="Hinzufügen" aria-expanded={addOpen} aria-controls="add-figure-options"
        onClick={() => { setAddOpen(!addOpen); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault(); setAddOpen(true); requestAnimationFrame(() => firstOption.current?.focus());
          }
        }}><span aria-hidden="true">+</span></button>
    </div>
  </>;
}
