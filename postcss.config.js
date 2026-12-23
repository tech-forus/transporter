import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import fleetDark from './postcss-fleet-dark.js';

// data-app="fleet" is set by useEmbeddedTheme when the FreightCompare Fleet app says so; the website and the shipper app never get it.
export default {
  plugins: [tailwindcss, autoprefixer, fleetDark({ selector: 'html.dark[data-app="fleet"]' })],
};
