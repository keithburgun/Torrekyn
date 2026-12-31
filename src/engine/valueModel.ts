/** Gives the bots the trained turn judge (value.ts). Loaded with the personas, so it's there wherever rivals play. */
import MODEL from '../data/aiValue.json';
import { valueStore } from './valueStore';

valueStore.raw = MODEL;
