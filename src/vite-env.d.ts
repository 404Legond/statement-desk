/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_BUILD?: string;
  readonly VITE_APP_VERSION?: string;
  readonly VITE_PHONE_RELAY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.module.css" {
  const classes: { readonly [key: string]: string };
  export default classes;
}
