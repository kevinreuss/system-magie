import { useEffect, useRef, useState, type ReactNode } from 'react';
import { categoryFeatures, figureCategories, figureType, figureTypes, type FigureCategory, type FigureType } from '../figures';
import { FIGURE_COLORS, FIGURE_WOOD_COLOR } from '../figures/colors';
import { formatFigureSize } from '../figures/size';
import { getSelectedRoomId, rooms, type RoomId } from '../rooms';
import type { SceneController, SceneState } from '../state/types';
import { FigureColorPicker } from './FigureColorPicker';
import { FigureNameField } from './FigureNameField';
import { FigureSizePicker } from './FigureSizePicker';

const figureTypeList = Object.keys(figureTypes) as FigureType[];
// Vorschaubilder aus tools/figure-icons.html, je Typ eine Datei <typ>.png.
const iconFiles = import.meta.glob<string>('../assets/figure-icons/*.png', { eager: true, import: 'default' });
const figureIcon = (type: FigureType) => iconFiles[`../assets/figure-icons/${type}.png`];

type Panel = 'menu' | 'add' | 'name' | 'color' | 'size' | 'more';
type Align = 'start' | 'center';

const svg = (children: ReactNode) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const icons = {
  menu: svg(<path d="M4 7h16M4 12h16M4 17h16" />),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  back: svg(<path d="M15 18l-6-6 6-6" />),
  eye: svg(<><ellipse cx="12" cy="12" rx="9" ry="5" /><circle cx="12" cy="12" r="2" /></>),
  trash: svg(<><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></>),
  more: svg(<><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>),
  close: svg(<path d="M6 6l12 12M18 6 6 18" />),
};

/**
 * Eine Leiste oben für alles: Menü, Hinzufügen und – nur bei Auswahl – die
 * Eigenschaften der Figur. Jede Eigenschaft öffnet erst auf Tipp ein eigenes
 * kleines Fenster; schmale Bildschirme zeigen es als Blatt von unten.
 */
export function Toolbar({ state, controller }: { state: SceneState; controller: SceneController | null }) {
  const [open, setOpen] = useState<Panel | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const triggers = useRef<Partial<Record<Panel, HTMLButtonElement | null>>>({});
  const selected = controller ? state.figures.find((f) => f.id === state.selectedFigureId) ?? null : null;
  const inView = state.figureViewId !== null;
  const currentRoom = getSelectedRoomId();

  function close(refocus = false) {
    const panel = open;
    setOpen(null);
    if (refocus && panel) triggers.current[panel]?.focus();
  }

  // Wechselt die Auswahl, gehören offene Eigenschaften nicht mehr zur Figur.
  useEffect(() => {
    setOpen((o) => (o === 'menu' || o === 'add' ? o : null));
  }, [selected?.id]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() =>
      popover.current?.querySelector<HTMLElement>('input, button:not(:disabled):not(.pop-close)')?.focus());
  }, [open]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (open) { close(true); return; }
      const target = event.target as HTMLElement;
      if (selected && !target.closest('input, textarea')) controller?.selectFigure(null);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', onKey);
    };
  });

  function trigger(panel: Panel, title: string, content: ReactNode, className = '') {
    return <button type="button" className={`tb-btn ${className}`} title={title} aria-label={title}
      aria-haspopup="dialog" aria-expanded={open === panel}
      ref={(el) => { triggers.current[panel] = el; }}
      onClick={() => setOpen(open === panel ? null : panel)}>{content}</button>;
  }

  function item(panel: Panel, align: Align, button: ReactNode, title: string, content: ReactNode,
    { keepTop = false, className = '' } = {}) {
    return <div className={`tb-item align-${align} ${className}`}>
      {button}
      {open === panel && <div ref={popover} className={`tb-popover${keepTop ? ' keep-top' : ''}`}
        role="dialog" aria-label={title}>
        <div className="pop-head">
          <span>{title}</span>
          <button type="button" className="pop-close" aria-label="Schließen" onClick={() => close(true)}>{icons.close}</button>
        </div>
        {content}
      </div>}
    </div>;
  }

  function changeRoom(id: RoomId) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', id);
    window.location.assign(url.href);
  }

  function addFigure(type: FigureType) {
    controller?.addFigure(type);
    setOpen(null);
  }

  const menu = item('menu', 'start', trigger('menu', 'Menü', icons.menu), 'Raum', <>
    <div className="pop-list">
      {(Object.keys(rooms) as RoomId[]).map((id) => <button type="button" key={id} className="pop-row"
        aria-pressed={id === currentRoom} disabled={id === currentRoom} onClick={() => changeRoom(id)}>
        <span>{rooms[id].name}</span><span className="pop-check" aria-hidden="true">{id === currentRoom ? '✓' : ''}</span>
      </button>)}
    </div>
    <p className="pop-note">Beim Raumwechsel startet die Aufstellung neu.</p>
  </>);

  const add = item('add', 'start',
    trigger('add', 'Hinzufügen', <>{icons.plus}<span className="tb-text">Hinzufügen</span></>, 'tb-primary'),
    'Hinzufügen', (Object.keys(figureCategories) as FigureCategory[]).map((category) =>
      <section key={category} className="add-section">
        <h3>{figureCategories[category]}</h3>
        <div className="icon-grid">
          {figureTypeList.filter((type) => figureTypes[type].category === category).map((type) =>
            <button type="button" key={type} className="icon-option" disabled={!controller}
              title={figureTypes[type].name} aria-label={figureTypes[type].name}
              onClick={() => addFigure(type)}><img src={figureIcon(type)} alt="" /></button>)}
        </div>
      </section>));

  let figureTools: ReactNode = null;
  if (selected && controller) {
    const type = figureType(selected.type);
    const features = categoryFeatures[type.category];
    const label = selected.name || type.name;
    const chip = <><img className="tb-figure-icon" src={figureIcon(selected.type)} alt="" />
      <span className="tb-name">{label}</span></>;
    const colorHex = selected.woodColor ?? FIGURE_WOOD_COLOR;
    const colorName = selected.woodColor === null ? type.defaultColorName
      : FIGURE_COLORS.find((c) => c.hex === selected.woodColor)?.name;
    const view = () => { setOpen(null); controller.enterFigureView(selected.id); };
    const remove = () => { setOpen(null); controller.removeFigure(selected.id); };
    figureTools = <>
      <span className="tb-sep" />
      {features.name
        // Wie Farbe und Größe: Beschriftung plus aktueller Wert, damit man sieht, dass man hier umbenennt.
        ? item('name', 'start', trigger('name', selected.name ? `Name: ${selected.name}` : 'Name vergeben', <>
          <img className="tb-figure-icon" src={figureIcon(selected.type)} alt="" />
          <span className="tb-text">Name</span>
          <span className={`tb-name tb-value${selected.name ? '' : ' is-empty'}`}>
            {selected.name || 'Name vergeben…'}</span></>, 'tb-chip'), 'Name',
          <FigureNameField figure={selected} controller={controller} onDone={() => close(true)} />, { keepTop: true })
        : <span className="tb-btn tb-chip is-static" title={label}>{chip}</span>}
      {features.color && item('color', 'center',
        trigger('color', `Farbe: ${colorName}`, <>
          <span className="tb-swatch" style={{ background: `#${colorHex.toString(16).padStart(6, '0')}` }} />
          <span className="tb-text">Farbe</span></>),
        'Farbe', <FigureColorPicker figure={selected} controller={controller} />)}
      {item('size', 'center',
        trigger('size', `Größe: ${formatFigureSize(selected.size)}`, <>
          <span className="tb-text">Größe</span><span className="tb-value">{formatFigureSize(selected.size)}</span></>),
        'Größe', <FigureSizePicker figure={selected} controller={controller} />)}
      {features.figureView && <button type="button" className="tb-btn tb-desktop-only" title="Sicht der Figur einnehmen"
        aria-label="Sicht der Figur einnehmen" onClick={view}>{icons.eye}<span className="tb-text">Sicht</span></button>}
      <button type="button" className="tb-btn tb-danger tb-desktop-only" title="Figur löschen" aria-label="Figur löschen"
        onClick={remove}>{icons.trash}<span className="tb-text">Löschen</span></button>
      {item('more', 'center', trigger('more', 'Weitere Aktionen', icons.more), 'Figur', <div className="pop-list">
        {features.figureView && <button type="button" className="pop-row" onClick={view}>
          <span>Sicht einnehmen</span>{icons.eye}</button>}
        <button type="button" className="pop-row pop-danger" onClick={remove}><span>Löschen</span>{icons.trash}</button>
      </div>, { className: 'tb-mobile-only' })}
    </>;
  }

  return <div id="toolbar-wrap">
    <div id="toolbar" ref={root} role="group" aria-label="Werkzeugleiste">
      {inView
        // In der Figurensicht zählt nur der Weg zurück.
        ? <button type="button" className="tb-btn tb-outline" onClick={() => controller?.exitFigureView()}>
          {icons.back}<span>Sicht beenden</span></button>
        : <>
          {/* Feste Knöpfe zuerst: Figuren-Werkzeuge klappen nach rechts auf, ohne sie zu verschieben. */}
          {menu}
          <span className="tb-sep" />
          {add}
          {figureTools}
        </>}
    </div>
  </div>;
}
