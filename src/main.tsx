import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { preloadActiveCatalog } from './data/catalogs';
import './index.css';

const root = createRoot(document.getElementById('root')!);

function mount() {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// Se o usuario ja estava usando um curso oficial que nao vem no pacote inicial,
// baixa a grade dele (1 arquivo pequeno, depois fica em cache do navegador) antes de abrir o app.
const bootEl = document.getElementById('root');
if (bootEl && !bootEl.firstChild) {
  bootEl.innerHTML =
    '<div style="display:flex;min-height:100vh;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#64748b;font-size:14px">Carregando seu curso…</div>';
}
preloadActiveCatalog().finally(mount);
