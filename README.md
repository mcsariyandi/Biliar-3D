# Biliar 3D

Game biliar 3D (8-Ball, 9-Ball, Snooker, Neon, Turnamen, Trick Shot, Time Attack, Latihan) untuk HP Android,
bisa main offline lawan komputer atau **online berdua** lewat kode room.

## Main langsung
- **APK Android**: buka tab **Releases** di repo ini → unduh `Biliar3D-v12.x.apk` → install.
  Versi baru bisa langsung di-install di atas versi lama (tanda tangan APK selalu sama).
- **Browser / AppMint**: buka `index.html` di akar repo (satu file, sudah berisi semuanya, tanpa internet).

## Fitur v12
- Grafik 3D WebGL (Three.js): meja kayu berpernis, kain felt, bola mengilap, bayangan 3 lampu, bloom (kualitas Tinggi).
- Kamera Atas / 3D Miring / Belakang Stik / Bebas, replay sinematik dengan gerak lambat.
- Fisika: spin, **massé** & **jump shot** (slider ANGKAT di bawah SPIN), garis pantulan bola putih.
- Online (8-Ball, 9-Ball, Snooker): kode room 4 huruf, batas waktu 45 detik per giliran, emote,
  **lanjut main** setelah koneksi putus / aplikasi tertutup, rekor lawan online.
- Level & XP, 17 pencapaian, stik yang terbuka bertahap.
- Getar & suara yang mengikuti posisi kamera; tombol Back Android membuka menu dulu.

## Struktur
| File | Isi |
|---|---|
| `index.html` | Game jadi (hasil build, satu file) |
| `dev.html` | Halaman sumber untuk Vite (`npm run dev`) |
| `src/game/render3d.ts` | Renderer 3D |
| `src/game/engine.ts` | Aturan, fisika, AI, replay, protokol online |
| `src/game/physics.ts` | Fisika bola (termasuk lompatan) |
| `src/game/net.ts` | Klien MQTT mini + kanal andal (urut, ack, kirim ulang) |
| `src/game/store.ts` | Statistik, XP, pencapaian, rekor online |
| `android/` | Pembungkus WebView Android (layar penuh landscape, Back, bagikan, getar) |
| `.github/workflows/android.yml` | GitHub Action: build game → build APK → terbitkan di Releases |

## Build sendiri
```bash
npm install
npm run build        # menghasilkan dist/index.html, lalu menyalin ke index.html & android/app/src/main/assets/www/
```
APK dibangun otomatis oleh GitHub Action setiap push ke `main` (atau jalankan manual dari tab **Actions** → *Build APK* → *Run workflow*).

## Online — catatan teknis
Tidak butuh server sendiri: pesan dikirim lewat broker MQTT publik (EMQX, HiveMQ, Mosquitto) sekaligus sebagai cadangan.
Penembak adalah sumber kebenaran; HP lawan ikut menyimulasikan lalu menyamakan hasil akhir, jadi kedua layar selalu sama.
Untuk uji lokal bisa pakai broker sendiri: `index.html?broker=ws://IP:PORT/mqtt`.

Kunci tanda tangan APK (`android/app/biliar3d.keystore`, sandi `biliar3d`) sengaja disimpan di repo supaya setiap APK bisa
menimpa versi sebelumnya. Untuk rilis ke Play Store, ganti dengan kunci pribadi yang disimpan sebagai *GitHub Secret*.
