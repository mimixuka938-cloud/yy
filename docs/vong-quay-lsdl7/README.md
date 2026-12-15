# Vòng quay tử thần V6.7.0 · Lịch sử & Địa lí 7

Trò chơi ôn tập bằng tiếng Việt cho giáo viên trình chiếu trên TV lớp học. Vòng thứ nhất chọn học sinh; vòng thứ hai giao một gói câu hỏi cố định, ngẫu nhiên hoặc hỗn hợp. Điểm game giữ riêng; sổ KTTX nội bộ ghi từng bài làm và cần giáo viên duyệt, không kết nối với sổ điểm nhà trường.

## Thay đổi V6.7.0 — giáo viên cộng/trừ điểm vấn đáp

- Mở **Vấn đáp** từ thanh công cụ (trong chế độ TV là **Giáo viên**). Mỗi học sinh có các nút **+1 điểm**, **+2 đúng**, **−2 sai**.
- Học sinh trả lời sai câu hỏi **vấn đáp ngoài gói đã chấm** sẽ bị trừ **2 điểm trò chơi**, có xác nhận trước khi trừ. Điểm không giảm dưới 0. Nếu chỉ còn 1 điểm thì về 0.
- Trả lời đúng có thể được cộng 1 hoặc 2 điểm theo lựa chọn của giáo viên. Có nút **Hoàn tác điểm** cho thao tác cộng/trừ mới nhất; ghi nhật ký tên học sinh, điểm trước/sau và nguyên nhân.
- Có thể bấm điểm trong khi đang làm câu, nhưng không khi vòng đang quay hoặc còn kết quả đã chốt chưa công bố. Điểm KTTX, lần trả lời trong gói, số vé, trạng thái an toàn và chu kỳ may mắn không bị thay đổi bởi chức năng điểm vấn đáp.
- Mỗi lớp dùng sổ điểm game riêng. Nếu trình duyệt không lưu được, thao tác cộng/trừ bị khôi phục. Bổ sung bài kiểm thử điều chỉnh điểm, sàn 0, hoàn tác, duy trì lượt đang làm và dữ liệu riêng từng lớp.

## Nền tảng V6.6.1 — mốc tự luận có số câu cụ thể

- Vòng nhiệm vụ TV ưu tiên hiện các ô **TL 01, 02, 03, 04, 05, 06, 07**, **TL 01+02**, **TL 06+07**, **TL 01+02+03**, **TL 05+06+07**, **TL 01–07** và nhiều tổ hợp có số thực khi nguồn câu tương ứng đang bật.
- Các lát mỏng vẫn cố gắng in mã TL đánh số theo chiều bán kính; mã đầy đủ và xác suất luôn đọc được qua bảng đối chiếu.\n- Mỗi mốc đánh số cố định chỉ trỏ đến đúng tổ hợp câu ấy; không gộp những câu khác dưới một tên tổ hợp chính xác. Nếu ngân hàng lớn, các mẫu khác được đưa vào nhóm tổng hợp có danh sách đối chiếu đầy đủ.
- Tại **Số ô & xác suất**, xem số ô thực trên vòng, tổng xác suất, các tổ hợp thành viên của nhóm và họ tên/mã câu nguồn. Vòng không rút lại kết quả, xác suất không đổi.
- Thêm kiểm thử hồi quy các mốc 01–07, 01+02, 06+07, tình huống thiếu nguồn câu, giới hạn số lát, xác suất và kết quả chọn.

## Nền tảng V6.5.3 — dùng nhiều lớp an toàn

- Mỗi lớp có dữ liệu lượt quay và KTTX riêng. Nút **Chơi lớp này** cho phép chuyển lớp nhanh mà không phải sửa danh sách. Không được sửa danh sách/xóa lớp có lượt chưa kết thúc.
- Lưu lớp là giao dịch có hoàn tác nếu bộ nhớ trình duyệt đầy hoặc có tab xung đột; xóa lớp chỉ xóa đúng điểm/sổ của lớp ấy sau cảnh báo.
- Vòng nhiệm vụ rất dày có số thứ tự để đối chiếu tên đầy đủ và xác suất ở **Đối chiếu số ô & xác suất**. Hệ thống quay vẫn tính đúng mọi trọng số.
- Chạy kiểm thử tự động trong GitHub Actions; chi tiết xem [Báo cáo sửa lỗi V6.5](BAO_CAO_SUA_LOI_V65.md).

## Nền tảng V5.1 — nhiều ô tổ hợp

- **156 mẫu gói** trên bộ 42 câu tham chiếu cộng 14 nguồn trong phiếu, tăng từ 26 mẫu. Bao gồm đủ 30 ô TN 01–30, đủ 7 ô TL riêng, 21 cặp TL, 35 bộ ba TL, các bộ 4–7 TL, 15 tổ hợp TN cố định, gói TN ngẫu nhiên 1–10 câu, gói trộn và gói tính/Đúng–Sai trong phiếu.
- Các ô giống mẫu PickerWheel như **TN 01+02**, **TN 02+04+08**, **TN 02+04+08+10**, **TL 01+02+03** và **6 TN + TL 01+02+03** giao đúng cơ cấu đã công bố. Số sau dấu cộng là số câu nguồn; số trước TN/TL là số câu bốc ngẫu nhiên.
- Thư viện đầy đủ **16 loại thẻ** được bật. Thẻ chỉ xuất hiện khi đủ điều kiện; Hồi sinh cần có bạn an toàn, Thêm thời gian cần bật đồng hồ, Hóa giải cần hiệu ứng nhân bản. Tổng xác suất thẻ vẫn 15% khi có thẻ hợp lệ, nhiệm vụ 85%; thêm nhánh không làm các thẻ lấn hết phần học bài.
- Nâng cấp tự bổ sung các mẫu còn thiếu, mở phạm vi toàn đề một lần và giữ câu/mẫu đã tắt, trọng số đã sửa, danh sách lớp và điểm. Lượt đang dở giữ nguyên gói đã chốt; thay đổi được áp dụng từ lượt sau. Có nút bổ sung lại thư viện mà không xóa mẫu tự tạo.
- Vòng giữ đường kính tối đa theo màn hình; các ô xen kẽ nhiều màu. Mã tổ hợp và giải thích hiện ở bảng đọc lớn, kết quả công bố đủ từng số câu. Nhiều nhánh làm chữ trên từng lát nhỏ hơn; bảng đọc kim và bảng kết quả dành cho học sinh nhìn từ xa.
- Bộ chỉ có bảy nguồn tự luận vẫn tạo được **75 gói hợp lệ**. Mẫu thiếu nguồn bị khóa kèm lý do, không tạo câu giả và không rút ngắn gói. Mỗi bộ tối đa 250 mẫu.

## Nền tảng V5

- **TV tối đa**: vòng chính nằm giữa màn hình, menu ở góc, nút quay ở tâm. Họ tên đầy đủ vẫn hiện trên vòng và bảng đọc kim. Sinh đôi có hai vòng cân đối, xem riêng A/B hoặc A → B tuần tự; đổi góc nhìn không bốc lại kết quả.
- **Gói thật, số thật**: `6 TN` bốc sáu nguồn khác nhau; `TL 01+02+03` làm đúng ba số đã ghi; `TL 01–07` làm đủ bảy câu. Gói thiếu nguồn bị khóa toàn bộ, không tự bớt câu. Mọi mã câu được chốt và lưu trước hoạt cảnh.
- 24 mẫu nền có tổng trọng số 100, cùng hai mẫu phủ câu ngắn/Đúng–Sai được giữ để tương thích dữ liệu cũ. V5.1 bổ sung 130 mẫu, vẫn bao phủ đủ 56 nguồn; trọng số và tỷ lệ thực được chuẩn hóa theo các mẫu đang hợp lệ.
- Mặc định lần quay đầu dành **85% nhiệm vụ, 15% thẻ** nếu có thẻ hợp lệ. Có thể đổi về preset gọn gồm Bảo vệ, May mắn, Gợi ý, Hồi sinh, ×2, ×4, ×8; V5.1 mặc định dùng thư viện đầy đủ 16 loại. Thẻ không đủ điều kiện bị khóa. Sau một biến cố của cả lượt, chỉ quay nhiệm vụ. Tỷ lệ trên màn hình là của lần quay hiện tại, không phải xác suất kết quả cuối lượt sau lựa chọn.
- Phiếu máy tính được ghép một lần bằng mã nguồn ổn định: **10 bài tính C01–C10 và 4 tư liệu Đúng–Sai C12–C15** (26 mục trả lời). Không tự tạo C11. C13 nối qua hai trang. Phiếu không chứa câu trắc nghiệm một lựa chọn hay tự luận.
- Bài tính giữ đơn vị triệu người/nghìn km², lời giải và quy ước làm tròn công bố trước. C15D giữ nguyên câu gốc và được đánh dấu giáo viên chấm tay; web không khẳng định một bất đẳng thức chính xác từ số “khoảng”.
- Sổ **KTTX** tạo theo lớp và cột đích, mỗi TN đúng +1 chờ duyệt, không phụ thuộc đạt trên 50% của game. Đúng–Sai chấm riêng A–D, tính toán theo bốn tiêu chí, tự luận theo hai tiêu chí. Điểm các dạng ngoài TN có thể cấu hình khi tạo cột.
- Trần cột: `min(10, điểm gốc + điểm cộng đã duyệt)`. Lưu riêng điểm bài làm thô, phần thực cộng, cơ hội đã giao và trạng thái duyệt. Cùng nguồn/tiêu chí chỉ nhận tối đa điểm đã công bố; chấm lại có thể bù phần chưa đạt khi giáo viên duyệt, không cộng lặp phần đã đạt.
- Danh sách lớp hai cột tiếp tục ghép **Họ và tên đệm + Tên** theo đúng hàng. Nguồn đề cương, thẻ đang có, điểm game, tiến độ và bản sao cũ được giữ. Bộ lọc/mẫu gói đổi giữa lượt chỉ có hiệu lực ở lượt kế tiếp.

## Bắt đầu sử dụng

1. Mở **Lớp**, dán danh sách một hoặc hai cột, kiểm tra bản xem trước rồi lưu lớp. Tên trùng vẫn có mã riêng. Sửa chính tả giữ hồ sơ học sinh.
2. Mở **Đề**, tải PDF có lớp chữ, DOCX/TXT hoặc dán nội dung. Kiểm tra dạng, số nguồn và các mục được báo cần xem lại.
3. Mở **Gói → Đa dạng toàn đề** để dùng các mẫu tự động; có thể bật/tắt, đổi trọng số, thêm gói ngẫu nhiên/hỗn hợp hoặc nhập các tổ hợp cố định cũ.
4. Nếu ghi KTTX, mở **Menu → KTTX**, tạo cột/lần đánh giá và công bố thang điểm trước khi quay. Chưa chọn cột thì chỉ luyện tập.
5. Chọn **Cá nhân** hoặc **Sinh đôi**, quay tên rồi quay gói. Giáo viên chấm từng câu hoặc từng tiêu chí, chốt lượt rồi duyệt bài trong sổ KTTX.
6. Trong **Cài đặt**, chọn chữ Rất lớn, chế độ TV, nhịp quay và âm lượng. Nút toàn màn hình có thể cần một lần bấm theo yêu cầu của trình duyệt.

## Bộ số tham chiếu và nội dung đề

Bản công khai có bộ tham chiếu **42 số câu**: 30 TN, 4 tính toán/trả lời ngắn, 1 câu Đúng–Sai gồm bốn ý và 7 tự luận. TN 16–30 và TL 05–07 giữ số nguồn. Bộ số không chứa nội dung hoặc đáp án tài liệu riêng của lớp. Có thể dùng số để học sinh làm trên đề giấy hoặc ghép nội dung sau khi đối chiếu đúng tài liệu.

PDF ảnh quét chưa có OCR tự động trong ứng dụng. Khi chưa đọc được chữ, giao diện báo để nhập văn bản hoặc tiếp tục bằng bộ số. Không khẳng định đã nhận dạng đầy đủ một tài liệu chưa được đối chiếu.

## Luật học bài

- Đạt **trên 50%** điểm rubric của gói mới an toàn. Với câu đúng/sai 1/0, tương đương 1/1, 2/2, 2/3, 3/4. Mẫu số là điểm tối đa của bài đã giao, không phải phần điểm còn trống của cột KTTX.
- Người an toàn rời vòng tên. Khi được hồi sinh, giữ điểm và sổ câu đã nhận thưởng để không cộng lại vô hạn.
- Sinh đôi chọn hai mã học sinh khác nhau, giao/chấm riêng và lưu kết quả từng bạn.
- Có 16 loại thẻ theo điều kiện, gồm Hồi sinh, Bảo vệ, Nhân bản ×2/×4/×8, Hóa giải, Đổi câu, Gợi một từ, Thêm thời gian, Sửa đáp án và Giải thích vì sao. Một biến cố tối đa cho cả lượt rồi tiếp tục học bài.
- Nhân bản tối đa tám vé, có thời hạn; diện tích vòng tên biểu diễn đúng số vé. Khi không đủ điều kiện, thẻ bị khóa kèm lý do.
- Thẻ bảo vệ chỉ được dùng khi thực sự chặn hậu quả; học sinh vẫn trả lời và sửa lỗi.
- Sửa tối đa ba mục trọng tâm, mỗi mục 10 lần. Xác nhận viết và kiểm tra nhớ lại là hai bước; có phương án kiểm tra bằng lời. Nhiệm vụ sửa lỗi không sinh điểm mới và không tăng mẫu số gói câu.
- Kết quả được chốt trước hoạt cảnh. Tải lại trang, phóng to hoặc bỏ qua hiệu ứng giữ nguyên kết quả. Hoàn tác lượt đôi khôi phục đồng bộ cả lượt.

## Lưu dữ liệu và nâng cấp

Danh sách, đề cương và tiến độ nằm trên trình duyệt đang dùng; ứng dụng không gửi những dữ liệu đó vào kho GitHub. Chia sẻ liên kết game không chia sẻ dữ liệu lớp của bạn. Dùng **Tải bản sao / Nhập bản sao** khi chuyển máy hoặc trình duyệt.

V5 giữ định dạng phiên V3, thêm chế độ mẫu gói và sổ KTTX riêng. Ván/lượt cũ đã bắt đầu giữ cấu hình đã chốt; áp dụng cấu hình mới ở lúc nghỉ hoặc lượt kế tiếp. Đổi CSS/phông chữ không đặt lại điểm. Điểm game cũ không tự đổi thành KTTX; phiên mới có mã riêng để không trùng bằng chứng của lần chơi trước. Hoàn tác thu hồi bản ghi trong sổ nội bộ và lưu dấu vết, không thu hồi tệp CSV đã xuất. Ván V2 có tiến độ vẫn có đường tiếp tục theo luật cũ.

## TV và âm thanh

Phông tiếng Việt được đóng gói cùng ứng dụng: Be Vietnam Pro cho nội dung, Baloo 2 cho tiêu đề. Hai bảng đọc tên và chế độ phóng to phục vụ lớp đông; không thể bảo đảm mọi họ tên trên 45 nhánh đều đọc đồng thời từ mọi khoảng cách.

Nhạc gốc và cue đã có trong `assets/audio`. Nhịp WOW 7 giây / tiêu chuẩn 4,5 giây / nhanh 3 giây. Nhạc dừng khi làm bài, hai vòng dùng chung mixer, tắt loa dừng toàn bộ âm thanh. Chế độ giảm chuyển động giữ cùng kết quả.

## Kiểm tra mã và trình duyệt

Chạy Node.js 24 trở lên:

```bash
npm test
python3 -m http.server 8000
```

Mở `http://localhost:8000`. Không mở trực tiếp bằng `file://` vì trình duyệt cần HTTP để tải ES module và PDF worker. Ứng dụng chạy tĩnh, không cần bước build hoặc API key.

`?qa=1&tv=1` dùng khóa dữ liệu thử riêng. `tests/v5-visual.html` tạo dữ liệu minh họa 24/35/45 tên và các cảnh gói/câu tính/Đúng–Sai/KTTX ở viewport 1280×720, 1366×768, 1920×1080; không ghi đè khóa dữ liệu chơi thật. Bản kiểm tra có điều khiển chỉ định ô phục vụ nghiệm thu, tách khỏi luồng chơi thường.

## Mã nguồn

- `app.mjs`: lớp, bộ đề, lưu dữ liệu và chuyển phiên bản.
- `v3-app.mjs`: controller các cảnh V5, giữ tương thích phiên V3.
- `v3-rules.mjs`: engine thuần, chọn kết quả và chấm.
- `task-templates.mjs`: mẫu gói, chọn nguồn không lặp, kiểm tra đủ câu và ghép sinh đôi.
- `assessment.mjs`: sổ điểm nội bộ, chống cộng trùng nguồn/tiêu chí, duyệt và xuất CSV.
- `wheel-slots.mjs`: tương thích ô câu đơn/tổ hợp V4.
- `admin-v5.mjs`, `admin-v4.mjs`, `admin-v4.css`: quản lý đề/mẫu gói, ghép phiếu và sổ KTTX.
- `wheel.mjs`: vẽ và diễn hoạt; nhãn học sinh giữ đầy đủ họ tên.
- `validation.mjs`: kiểm tra bản sao và lượt đang dở.
- `parser.mjs`, `pdf-reader.mjs`, `docx-reader.mjs`, `bank-v3.mjs`: nhập/đối chiếu nội dung, giữ số nguồn.

Website chính: https://mimixuka938-cloud.github.io/yy/vong-quay-lsdl7/
