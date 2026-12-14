# Nhạc gốc của Vòng quay lớp học V3

Toàn bộ nhạc, giai điệu, hòa âm và nhịp trong thư mục này được viết và kết xuất riêng cho dự án bằng `tools/compose_audio.py`. Không dùng bản thu, mẫu âm thanh hay bài hát của bên thứ ba. Các nhạc cụ được tổng hợp ngoại tuyến bằng NumPy/SciPy; trình duyệt phát các tệp thu sẵn bằng Web Audio.

## Danh mục

| Tệp | Thời lượng | Vai trò |
| --- | ---: | --- |
| `lobby-adventure.ogg` | 32 giây | Giai điệu phiêu lưu D thứ, nhạc cụ gảy, chuông mềm, hòa âm và bộ gõ; lặp ở màn chờ. |
| `spin-harmony.ogg` | 7 giây | Hòa âm và giai điệu của lượt quay điện ảnh. |
| `spin-drums.ogg` | 7 giây | Bộ gõ tăng nhịp rồi giảm; đồng bộ với lượt quay. |
| `spin-magic.ogg` | 7 giây | Chuông và âm chuyển cảnh; có khoảng lặng trước khi công bố. |
| `spin-fast.ogg` | 3 giây | Bản phối ngắn cùng cao độ cho chế độ nhanh. |
| `spin-normal.ogg` | 4,5 giây | Bản phối ngắn cùng cao độ cho chế độ thường. |
| `classroom-cues.ogg` | 12,14 giây | Sprite gồm 12 tín hiệu: nhấn, tích, dừng, mở câu, công bố, may mắn, nhân bản, sinh đôi, hồi sinh, khiên, an toàn, động viên. |

`manifest.json` ghi thời lượng, độ lớn, vị trí của từng tín hiệu và kích thước tệp. Nhạc gốc: 32 kHz, stereo, mã hóa Ogg Vorbis. Tổng 7 tệp: **536.060 byte**. Không cần dịch vụ nhạc ngoài, khóa API hoặc mạng quảng cáo.

## Tạo lại

Yêu cầu Python 3, NumPy, SciPy và FFmpeg có bộ mã hóa `libvorbis`.

```sh
python tools/compose_audio.py
```

Có thể thêm `--preview /đường/dẫn/nghe-thử.wav` để tạo bản phối thử 22 giây ở ngoài thư mục triển khai. Script dùng hạt ngẫu nhiên cố định; cùng phiên bản thư viện tạo cùng phần biểu diễn. Byte mã hóa có thể khác theo phiên bản FFmpeg.

## Phát trong lớp

- Chỉ khởi động AudioContext sau thao tác nhấn/phím của giáo viên. Mở trang chưa phát nhạc.
- Mặc định nhạc 25%, hiệu ứng 50%, tổng 60%; ba thanh âm lượng độc lập.
- Hai vòng tên dùng một lượt nhạc chung. Không phát chồng hai bản nhạc quay.
- Khi hiện câu trên bảng, nhạc nền hạ về 0; tín hiệu xác nhận ngắn vẫn dùng mức hiệu ứng.
- Tắt loa, bỏ hiệu ứng, đổi tab hoặc dừng xem thử sẽ hủy âm đã hẹn.
- Nút nghe thử phát tối đa 10 giây và không tự đổi lựa chọn tắt tiếng đã lưu.
- Các tín hiệu tổng hợp nhỏ trong `wheel.mjs` chỉ là dự phòng khi tệp chưa tải/giải mã được.

Kiểm tra tự động có thể xác minh định dạng, thời lượng, độ lớn và hành vi mixer; kiểm tra này không thay thế việc nghe trên loa TV thực tế của lớp.
