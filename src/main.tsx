import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
// The title's typeface, served from this site (SIL Open Font License). Only the weight axis: two small files.
import '@fontsource-variable/fraunces/wght.css';
import './styles.css';
import './event.css';
import './tournament.css';
import './landscape.css';
import App from './App';
import { initAnalytics } from './lib/analytics';
import { declareCanonical } from './lib/embed';
import { IS_MATCH } from './config';
import { useStore } from './store';
import { showChampionshipResult } from './championshipResult';
import './championshipResult.css';

initAnalytics();
declareCanonical();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (IS_MATCH && useStore.getState().view === 'live') {
  showChampionshipResult(useStore.getState().settings.lang);
}
