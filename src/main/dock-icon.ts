type DockIconTarget<Image> = {
  setIcon: (image: Image) => void
}

export function setDevelopmentDockIcon<Image>(
  platform: NodeJS.Platform,
  isDevelopment: boolean,
  dock: DockIconTarget<Image> | undefined,
  image: Image
): void {
  if (platform === 'darwin' && isDevelopment) dock?.setIcon(image)
}
