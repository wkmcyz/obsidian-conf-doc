import {getLanguage,Platform} from 'obsidian';

// Obsidian restarts the UI on language changes. Only UI labels and explicitly
// inserted text use this choice. Saved Markdown is never translated on load.
export const chinese=/^zh(?:[-_]|$)/i.test(getLanguage());
export const tr=(zh,en)=>chinese?zh:en;
export const keys=shortcut=>Platform.isMacOS?shortcut:shortcut.replace('⌘','Ctrl+').replace('⌥','Alt+');
