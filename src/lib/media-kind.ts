// Pictures and short videos share the same galleries: the kind is read from the stored file's extension.
export const isVideoSrc = (src: string): boolean => /\.(mp4|webm|mov)(\?|#|$)/i.test(src);
export const VIDEO_TYPE = /^video\/(mp4|webm|quicktime)$/;
export const videoExt = (type: string): string => (type === "video/webm" ? "webm" : type === "video/quicktime" ? "mov" : "mp4");
export const MB = 1024 * 1024;
