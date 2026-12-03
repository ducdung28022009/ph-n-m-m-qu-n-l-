export interface DesktopServerInfo {
  isDesktopApp: boolean;
  platform: string;
  port: number;
  ip: string;
  url: string;
  dataDir: string;
}

export interface DntDesktopBridge {
  isDesktopApp: boolean;
  platform: string;
  getServerInfo: () => Promise<DesktopServerInfo>;
  openAudienceWindow: () => Promise<boolean>;
  openDataFolder: () => Promise<boolean>;
  toggleFullscreen: () => Promise<boolean>;
}

declare global {
  interface Window {
    dntDesktop?: DntDesktopBridge;
  }
}
