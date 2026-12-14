import { defineConfig } from 'vite';

// Relative asset paths: the same build runs at a domain root, under a sub-path, or as a private preview page.
export default defineConfig({ base: './' });
