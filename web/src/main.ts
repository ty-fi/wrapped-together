import { mount } from 'svelte';
import './styles/base.css';
import App from './App.svelte';
import { installLinkInterception } from './lib/router.svelte';

installLinkInterception();
mount(App, { target: document.getElementById('app')! });
