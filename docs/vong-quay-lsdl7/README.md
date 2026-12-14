# Vòng quay tử thần · Ôn tập lớp 7

Trò chơi ôn tập bằng tiếng Việt dành cho giáo viên trình chiếu trước lớp. Vòng thứ nhất chọn học sinh; vòng thứ hai chọn câu hỏi hoặc một biến cố. Giáo viên chấm trực tiếp, điểm chỉ dùng trong trò chơi.

Bản công khai gồm mã nguồn ứng dụng và dữ liệu minh họa chung. Để dùng cho lớp của mình, giáo viên nhập danh sách học sinh và đề cương ngay trong giao diện.

[Xem mã nguồn trên GitHub](https://github.com/mimixuka938-cloud/yy/tree/main/docs/vong-quay-lsdl7)

## Bắt đầu sử dụng

1. Mở **Lớp học**, đặt tên lớp và dán danh sách: mỗi dòng một tên, hoặc dán bảng từ Excel. Xem trước cột họ tên rồi bấm **Lưu và chọn lớp**. Tên trùng được giữ thành các học sinh riêng.
2. Mở **Đề cương**, chọn PDF có thể bôi chọn chữ, tệp TXT hoặc **Dán nội dung** từ tài liệu của bạn.
3. Kiểm tra câu hỏi, môn học và đáp án. Các mục chưa rõ được đánh dấu **Cần kiểm tra**; có thể sửa hoặc bỏ chọn trước khi bấm **Lưu và dùng bộ câu hỏi**.
4. Trong **Cài đặt**, chọn một đến ba câu mỗi lượt, bật/tắt biến cố và âm thanh.
5. Bấm **Quay chọn bạn**, xem thẻ công bố tên, rồi **Quay câu hỏi**. Gói câu hỏi được công bố trước khi trả lời. Giáo viên dùng **Đúng / Chưa đúng** để chấm; đáp án chỉ hiện khi bấm **Xem đáp án**.

**TV chữ lớn** bật mặc định cho dữ liệu mới. Nút **TV** đổi bố cục và ghi nhớ lựa chọn; **Toàn màn hình** là một nút riêng. Có chữ **Lớn / Rất lớn** và ba mức hiệu ứng; chế độ giảm chuyển động giữ nguyên kết quả.

## Giao diện V2

- Sân khấu tím–vàng, viền bánh xe có chiều sâu, năm tư thế mascot và font tiếng Việt được tải cùng ứng dụng.
- Vòng quay tận dụng khung thực tế. Số câu gốc, môn/phần và tiến trình của lượt là ba thông tin riêng.
- Nhóm câu trên vòng chỉ là cách hiển thị: kết quả vẫn được chọn một lần theo trọng số mục gốc. Với nhiều người, mã hiển thị đối chiếu với bảng danh sách; thẻ công bố giữ tên đầy đủ.
- Khi quay, có thể bỏ qua diễn hoạt để tới cùng kết quả đã lưu. Tắt âm có hiệu lực ngay. Lựa chọn giảm chuyển động của thiết bị được tôn trọng.
- Giữ khóa dữ liệu V1 và đọc lại các lớp, bộ đề, nhiệm vụ, điểm và lượt đang dở. Hiệu ứng không thay điểm môn học.

Phần nhận diện đề vẫn lấy chữ và quy tắc từ PDF/TXT; thay đổi đồ họa không bổ sung OCR hoặc tự động chấm tự luận.

## Đọc đề cương như thế nào?

Bộ đọc lấy lớp chữ sẵn có trong PDF, nhận diện các mục và số câu, nối nội dung qua trang, tách lựa chọn và ghép đáp án có trong tài liệu. Hỗ trợ bốn dạng: trắc nghiệm, trả lời ngắn, đúng/sai và tự luận.

Việc nhập **không dùng AI và không thực hiện OCR**. Với PDF ảnh quét, hãy dùng bản có lớp chữ hoặc dán văn bản. Đáp án thiếu được để trống để giáo viên bổ sung hoặc chấm trực tiếp; ứng dụng không tự giải câu hỏi.

Giới hạn nhập tệp hiện tại: 20 MB mỗi tệp, PDF tối đa 120 trang và tối đa 500 câu trong một lần nhập tệp. Khi dán nội dung, nên giữ các tiêu đề mục và cách đánh số như sau:

```text
I. TRẮC NGHIỆM 4 LỰA CHỌN
Câu 1. Nội dung câu hỏi của bạn…
A. Lựa chọn thứ nhất.
B. Lựa chọn thứ hai.
C. Lựa chọn thứ ba.
D. Lựa chọn thứ tư.

PHỤ LỤC: ĐÁP ÁN
I. ĐÁP ÁN TRẮC NGHIỆM 4 LỰA CHỌN
Câu 1: A
```

## Luật chơi hiện tại

- Mỗi học sinh bắt đầu với **10 điểm** và một vé tên.
- Đúng **trên 50%** số câu được giao thì an toàn: 1/2 chưa đạt, 2/3 đạt. Người an toàn được đưa khỏi vòng tên; người chưa đạt nghỉ một lượt quay rồi trở lại.
- **Lượt đạt:** mỗi câu đúng chưa từng được thưởng trong phiên cộng 2 điểm; mỗi câu sai trừ 1 điểm, tối đa trừ 3 điểm/lượt.
- **Lượt chưa đạt:** không cộng điểm câu đúng; chỉ trừ theo số câu sai, tối đa 3 điểm/lượt. Điểm không xuống dưới 0.
- Câu đã được thưởng không cộng lại khi gặp lần nữa hoặc sau hồi sinh.
- **Nhân tên ×2, ×4, ×8:** tăng số vé nếu chưa vượt qua gói câu hỏi, tối đa 8 vé. Mức 2 hoặc 4 tồn tại hai lượt đủ điều kiện; mức 8 tồn tại một lượt. Khi nhóm đủ điều kiện có dưới 10 người, mức 8 được hạ xuống 2 trước lượt quay và giữ nguyên thời hạn còn lại.
- **May mắn** miễn lượt; **Tự chọn câu** cho chọn câu đầu tiên của gói; **Lá chắn** chặn một lần nhân tên.
- **Hồi sinh** đưa một người an toàn trở lại với một vé, giữ điểm và sổ câu đã nhận thưởng; tối đa một lần/người và ba lần/phiên.
- **Viết đúng 30 lần** là nhiệm vụ sửa một từ khóa hoặc ý ngắn, với hướng dẫn thời lượng tối đa hai phút. Giáo viên xác nhận hoàn thành để cộng 1 điểm riêng, hoặc miễn nhiệm vụ. Mỗi học sinh nhận tối đa một nhiệm vụ trong phiên.

Thẻ nhân tên và nhiệm vụ sửa lỗi thay phần trừ điểm sai của lượt. Lá chắn chặn hệ số vẫn giữ quyền miễn phần trừ điểm đó. Nhiệm vụ chưa hoàn thành tiếp tục nằm trong mục **Sửa lỗi** khi chuyển lượt hoặc tải lại trang.

## Lưu lớp, tiến độ và chuyển máy

Dữ liệu được giữ trong `localStorage` của trình duyệt, với khóa `vong-quay-lop-hoc.v1`. Ứng dụng lưu các lớp, bộ câu hỏi đã nhập, điểm, nhiệm vụ và lượt đang chơi. Kết quả quay được chốt trước hoạt ảnh để khôi phục đúng lượt đang dở sau khi tải lại.

PDF và danh sách người dùng nhập được xử lý trên trình duyệt, không gửi tới một API lưu trữ. **Chia sẻ liên kết trang công khai không chia sẻ danh sách học sinh, đề cương riêng hay tiến độ của bạn**; người mở liên kết trên thiết bị khác có dữ liệu trình duyệt của họ.

Dùng **Tải bản sao** để xuất JSON và **Cài đặt → Nhập bản sao** để chuyển sang máy khác. Bản sao chứa dữ liệu lớp của bạn. Đổi trình duyệt, đổi tên miền hoặc xóa dữ liệu trang không tự mang tiến độ theo; hãy xuất bản sao trước khi chuyển.

Nút **Ván mới** giữ danh sách và bộ đề cương, bắt đầu lại điểm và tiến độ. Lưu thay đổi danh sách lớp cũng bắt đầu một ván mới cho lớp đó.

## Chạy mã nguồn trên máy

Đứng trong thư mục `docs/vong-quay-lsdl7`, chạy máy chủ HTTP tĩnh. Ví dụ với Python 3:

```bash
python3 -m http.server 8000 --directory .
```

Mở [http://localhost:8000](http://localhost:8000). Nếu máy dùng lệnh `python`, thay `python3` bằng `python`.

Ứng dụng không cần bước build hoặc cài các gói npm để chạy. Hãy mở qua HTTP/HTTPS thay vì nhấp trực tiếp `index.html` bằng `file://`, để trình duyệt tải được ES modules và PDF worker.

## Triển khai

Đưa toàn bộ thư mục này lên một máy chủ web tĩnh, giữ nguyên cấu trúc `assets/` và `vendor/`. Điểm vào là `index.html` ngay tại gốc thư mục ứng dụng. Máy chủ cần phục vụ các tệp `.mjs` như JavaScript.

Với repository `mimixuka938-cloud/yy`, mã nguồn nằm độc lập tại `docs/vong-quay-lsdl7`. Nếu GitHub Pages được cấu hình phục vụ `docs/`, đường dẫn của game trong website Pages của repository là `/vong-quay-lsdl7/`. Việc thêm mã nguồn vào GitHub không tự bật GitHub Pages.

## Các thành phần chính

| Thành phần | Vai trò |
| --- | --- |
| `app.mjs` | Giao diện, lớp học, đề cương, tiến độ và thao tác giáo viên. |
| `core.mjs` | Hàm thuần xử lý danh sách, trọng số, điểm và thời hạn hiệu ứng. |
| `parser.mjs` | Tách đề cương và ghép đáp án từ văn bản được cung cấp. |
| `pdf-reader.mjs` | Đọc lớp chữ PDF và ghép dòng theo vị trí. |
| `validation.mjs` | Kiểm tra dữ liệu đã lưu và bản sao trước khi sử dụng. |
| `wheel.mjs`, `ui.mjs` | Vẽ vòng quay, chuyển động và tiện ích giao diện. |
| `styles.css`, `tv.css` | Bố cục thường, chữ lớn và hiệu ứng trình chiếu. |
| `assets/` | Hình giao diện và dữ liệu minh họa chung của bản công khai. |
| `vendor/` | PDF.js, worker và giấy phép đi kèm. |

Bộ đọc PDF và dữ liệu minh họa có sẵn trong thư mục ứng dụng. Đề cương thực tế của từng lớp được giáo viên tự nhập bằng giao diện.
