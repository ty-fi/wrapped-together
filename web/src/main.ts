import { mount } from 'svelte';
import './styles/base.css';
import App from './App.svelte';
import { installLinkInterception } from './lib/router.svelte';
import { installErrorCapture } from './lib/telemetry';
import { applyCssVars } from './lib/theme.svelte';

installErrorCapture();
applyCssVars();
installLinkInterception();
mount(App, { target: document.getElementById('app')! });
