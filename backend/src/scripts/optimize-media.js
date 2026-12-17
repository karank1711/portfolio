/**
 * One-time / ops script: compress existing portfolio media and refresh bootstrap.
 * Usage: node src/scripts/optimize-media.js
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import '../config/env.js';
import { getSupabase } from '../config/supabase.js';
import { getPublicPortfolio } from '../services/portfolio.service.js';
import { publishPortfolioBootstrap } from '../services/bootstrap.service.js';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const WORK = join(tmpdir(), `portfolio-optimize-${Date.now()}`);
mkdirSync(WORK, { recursive: true });

function findFfmpeg() {
  try {
    const installer = require('@ffmpeg-installer/ffmpeg');
    if (installer?.path && existsSync(installer.path)) return installer.path;
  } catch {
    // Fall through to PATH / winget installs.
  }
  const candidates = ['ffmpeg', 'ffmpeg.exe'];
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['-version'], { encoding: 'utf8' });
    if (probe.status === 0) return bin;
  }
  const wingetPath = 'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe';
  if (existsSync(wingetPath)) return wingetPath;
  return null;
}

async function download(url, dest) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} for ${url}`);
  const buf = Buffer.from(await response.arrayBuffer());
  writeFileSync(dest, buf);
  return buf;
}

async function uploadBuffer(bucket, path, buffer, contentType) {
  const supabase = getSupabase();
  const { error } = await supabase.storage.from(bucket).upload(path, buffer, {
    contentType,
    upsert: true,
    cacheControl: '31536000',
  });
  if (error) throw error;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

async function optimizeRaster({ bucket, url, pathHint, maxEdge }) {
  if (!url || url.toLowerCase().endsWith('.pdf')) return null;
  const sourcePath = join(WORK, `${crypto.randomUUID()}-src`);
  await download(url, sourcePath);
  const outPath = `${pathHint || 'optimized'}/${crypto.randomUUID()}.webp`;
  const buffer = await sharp(readFileSync(sourcePath), { failOn: 'none' })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78, effort: 4 })
    .toBuffer();
  const publicUrl = await uploadBuffer(bucket, outPath, buffer, 'image/webp');
  return { path: outPath, url: publicUrl, bytes: buffer.length };
}

async function optimizeHeroVideo(profile) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) {
    console.warn('ffmpeg not found — skipping video re-encode (poster still attempted via sharp if image exists)');
    return null;
  }
  if (!profile?.profileMediaUrl) return null;

  const src = join(WORK, 'hero-src.mp4');
  const outVideo = join(WORK, 'hero-out.mp4');
  const outPoster = join(WORK, 'hero-poster.webp');
  await download(profile.profileMediaUrl, src);

  const videoResult = spawnSync(ffmpeg, [
    '-y', '-i', src,
    '-vf', 'scale=min(720\\,iw):-2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-profile:v', 'main', '-crf', '28', '-movflags', '+faststart',
    '-an', outVideo,
  ], { encoding: 'utf8' });
  if (videoResult.status !== 0) {
    console.error(videoResult.stderr);
    throw new Error('ffmpeg video encode failed');
  }

  const posterResult = spawnSync(ffmpeg, [
    '-y', '-i', src, '-ss', '00:00:00.200', '-frames:v', '1', outPoster.replace(/\.webp$/, '.png'),
  ], { encoding: 'utf8' });
  const posterPng = outPoster.replace(/\.webp$/, '.png');
  if (posterResult.status !== 0 || !existsSync(posterPng)) {
    throw new Error('ffmpeg poster extract failed');
  }
  const posterBuffer = await sharp(posterPng)
    .resize({ width: 720, height: 720, fit: 'cover' })
    .webp({ quality: 76 })
    .toBuffer();
  writeFileSync(outPoster, posterBuffer);

  const videoBuf = readFileSync(outVideo);
  const videoPath = `videos/${crypto.randomUUID()}.mp4`;
  const posterPath = `photos/${crypto.randomUUID()}.webp`;
  const videoUrl = await uploadBuffer('profile', videoPath, videoBuf, 'video/mp4');
  const posterUrl = await uploadBuffer('profile', posterPath, posterBuffer, 'image/webp');

  const supabase = getSupabase();
  await supabase.from('profile').update({
    profile_media_type: 'video',
    profile_media_url: videoUrl,
    profile_media_path: videoPath,
    profile_image_url: posterUrl,
    profile_image_path: posterPath,
  }).eq('id', profile.id);

  console.log(`Hero video ${readFileSync(src).length} → ${videoBuf.length} bytes; poster ${posterBuffer.length} bytes`);
  return { videoUrl, posterUrl, videoBytes: videoBuf.length, posterBytes: posterBuffer.length };
}

async function main() {
  console.log('Loading portfolio…');
  const portfolio = await getPublicPortfolio({ force: true });
  const supabase = getSupabase();

  console.log('Optimizing hero media…');
  try {
    await optimizeHeroVideo(portfolio.profile);
  } catch (error) {
    console.error('Hero optimize failed:', error.message || error);
  }

  console.log('Optimizing project covers…');
  for (const project of portfolio.projects || []) {
    if (!project.coverImageUrl) continue;
    try {
      const before = (await fetch(project.coverImageUrl)).headers.get('content-length');
      const optimized = await optimizeRaster({
        bucket: 'projects',
        url: project.coverImageUrl,
        pathHint: 'covers',
        maxEdge: 1280,
      });
      if (!optimized) continue;
      await supabase.from('projects').update({
        cover_image_url: optimized.url,
        cover_image_path: optimized.path,
      }).eq('id', project.id);
      console.log(`Project ${project.title}: ~${before} → ${optimized.bytes}`);
    } catch (error) {
      console.error(`Project ${project.title} failed:`, error.message || error);
    }
  }

  console.log('Optimizing achievement images…');
  for (const item of portfolio.achievements || []) {
    if (!item.certificateUrl || item.certificateUrl.toLowerCase().endsWith('.pdf')) continue;
    try {
      const before = (await fetch(item.certificateUrl)).headers.get('content-length');
      const optimized = await optimizeRaster({
        bucket: 'achievements',
        url: item.certificateUrl,
        pathHint: 'certificates',
        maxEdge: 1000,
      });
      if (!optimized) continue;
      await supabase.from('achievements').update({
        certificate_url: optimized.url,
        certificate_path: optimized.path,
      }).eq('id', item.id);
      console.log(`Achievement ${item.title}: ~${before} → ${optimized.bytes}`);
    } catch (error) {
      console.error(`Achievement ${item.title} failed:`, error.message || error);
    }
  }

  const fresh = await getPublicPortfolio({ force: true });
  await publishPortfolioBootstrap(fresh);
  const bootstrapOut = join(ROOT, 'frontend/public/portfolio-bootstrap.json');
  writeFileSync(bootstrapOut, `${JSON.stringify(fresh)}\n`);
  console.log(`Bootstrap refreshed → ${bootstrapOut}`);
  rmSync(WORK, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
