import { Platform } from 'react-native';
import { registerRootComponent } from 'expo';

if (Platform.OS === 'web') {
  const css = document.createElement('style'); // the game fills the window: no page scroll bars, no text selection or pull-to-refresh while playing
  css.textContent = 'html,body{overflow:hidden;height:100%;margin:0;background:#1B1340;overscroll-behavior:none;user-select:none;-webkit-user-select:none;touch-action:none}*::-webkit-scrollbar{display:none}*{scrollbar-width:none}';
  document.head.appendChild(css);
  // The same app in the browser (react-native-web): CanvasKit, the Skia engine, has to be loaded before anything draws.
  const { LoadSkiaWeb } = require('@shopify/react-native-skia/lib/module/web');
  void LoadSkiaWeb({ locateFile: (file: string) => file }).then(() => registerRootComponent(require('./App').default));
} else {
  registerRootComponent(require('./App').default);
}
