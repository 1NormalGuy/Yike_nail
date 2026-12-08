import data from "./data/demo-nails.json";

export type DemoImage = { src: string; w: number; h: number; color: string };
export type DemoNail = {
  id: string;
  title: string;
  palette: string[];
  cap: string;
  tags: string[];
  count: number;
  images: DemoImage[];
};

type Payload = {
  stats: { notes: number; images: number; annotations: number; model: string };
  nails: DemoNail[];
};

const payload = data as Payload;

export const STATS = payload.stats;
export const NAILS = payload.nails;
export const CAT = NAILS[0];
export const LILAC = NAILS[1];
export const DARK = NAILS[2];
export const NUDE = NAILS[3];
export const MEOW = NAILS[4];
export const FLOWER = NAILS[5];

export const comma = (value: number) => value.toLocaleString("en-US");

export const WISH_NAILS = [LILAC, NUDE, MEOW, FLOWER, NAILS[6], NAILS[7]];
export const BROWSE_NAILS = NAILS.filter((nail) => nail.id !== DARK.id);
