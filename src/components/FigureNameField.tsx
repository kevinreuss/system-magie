import { useState } from 'react';
import type { FigureData, SceneController } from '../state/types';

export function FigureNameField({ figure, controller, onDone }: {
  figure: FigureData;
  controller: SceneController;
  onDone: () => void;
}) {
  const [name, setName] = useState(figure.name);
  function commit() {
    const normalized = name.trim();
    setName(normalized);
    controller.setName(figure.id, normalized);
  }
  return <form className="name-field" onSubmit={(event) => { event.preventDefault(); commit(); onDone(); }}>
    <input type="text" value={name} aria-label="Name" placeholder="Ohne Namen" enterKeyHint="done"
      onChange={(event) => { setName(event.target.value); controller.setName(figure.id, event.target.value); }}
      onBlur={commit} />
  </form>;
}
