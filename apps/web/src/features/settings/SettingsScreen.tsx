import { useState, type MouseEvent } from 'react';
import './settings.css';
import {
  editorFontSizes,
  type EditorPreferences,
} from './useEditorPreferences';

export function SettingsScreen({
  email,
  preferences,
  onSave,
  follow,
}: {
  email: string;
  preferences: EditorPreferences;
  onSave: (preferences: EditorPreferences) => boolean;
  follow: (event: MouseEvent<HTMLAnchorElement>, path: string) => void;
}) {
  const [storageError, setStorageError] = useState(false);

  function update(next: EditorPreferences) {
    setStorageError(!onSave(next));
  }

  return (
    <div className="settings-screen">
      <header className="page-welcome">
        <h1>Configurações</h1>
      </header>
      <section className="settings-section" aria-labelledby="study-settings">
        <div>
          <h2 id="study-settings">Preferências de estudo</h2>
          <p>
            Valem nos exercícios de código, nas atividades de turma e nas Provas
            de Fogo. As escolhas são salvas neste navegador.
          </p>
        </div>
        <div className="settings-card">
          <label className="settings-row">
            Tema do editor
            <select
              value={preferences.theme}
              onChange={(event) =>
                update({
                  ...preferences,
                  theme: event.target.value === 'dark' ? 'dark' : 'light',
                })
              }
            >
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </label>
          <label className="settings-row">
            Tamanho da fonte
            <select
              value={preferences.fontSize}
              onChange={(event) => {
                const fontSize = editorFontSizes.find(
                  (size) => String(size) === event.target.value,
                );
                if (fontSize !== undefined)
                  update({ ...preferences, fontSize });
              }}
            >
              {editorFontSizes.map((size) => (
                <option key={size} value={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
          <figure className="settings-preview">
            <figcaption>Prévia em C</figcaption>
            <pre className="study-code">
              <code>
                {'#include <stdio.h>\n\n'}
                <span>int</span>
                {' main(void) {\n    '}
                <span>int</span>
                {' notas[] = {8, 7, 9};\n    printf('}
                <em>{'"%d\\n"'}</em>
                {', notas[0]);\n    '}
                <span>return</span>
                {' 0;\n}'}
              </code>
            </pre>
          </figure>
          {storageError && (
            <p className="settings-storage-error" role="status">
              Preferências aplicadas nesta sessão. Este navegador não permitiu
              salvá-las.
            </p>
          )}
        </div>
      </section>
      <section className="settings-section" aria-labelledby="account-settings">
        <h2 id="account-settings">Conta</h2>
        <div className="settings-card">
          <div className="settings-row">
            <div>
              <h3>E-mail da conta</h3>
              <p>{email}</p>
            </div>
            <a
              className="action"
              href="/conta"
              onClick={(event) => follow(event, '/conta')}
            >
              Abrir Meu perfil
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
