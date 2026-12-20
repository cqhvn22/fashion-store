import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { chatService } from '../services/chat';
import { httpClient } from '../services/httpClient';
import { ChatWidget, FormattedChatMessage } from '../features/chat/ChatWidget';

describe('Chat dùng API AI', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('gửi cùng conversationId và hiển thị nguyên nội dung trả từ model', async () => {
    const post = vi.spyOn(httpClient, 'post').mockResolvedValue({
      data: { data: {
        id: 'answer-1', conversationId: 'conversation-1', role: 'ASSISTANT',
        content: 'Theo bảng size, bạn có thể cân nhắc size L [TL1].',
        answerOrigin: 'MODEL', provider: 'openrouter',
        sources: [{ documentId: 'size-1', title: 'Bảng size', excerpt: 'Size L', citation: 'TL1' }],
      } },
    });
    const answer = await chatService.send('1.7m 58kg', 'conversation-1');
    expect(post).toHaveBeenCalledWith('/chat',
      { message: '1.7m 58kg', conversationId: 'conversation-1' },
      { timeout: 130000 });
    expect(answer.content).toContain('size L [TL1]');
    expect(answer.answerOrigin).toBe('MODEL');
  });

  it('báo lỗi API, không thay bằng câu trả lời soạn sẵn', async () => {
    vi.spyOn(httpClient, 'post').mockRejectedValue(new Error('OpenRouter đang bận'));
    await expect(chatService.send('Gợi ý áo ấm', 'conversation-1'))
      .rejects.toThrow('OpenRouter đang bận');
  });

  it('không gửi tọa độ khi khách hỏi về cửa hàng', async () => {
    const post = vi.spyOn(httpClient, 'post').mockResolvedValue({
      data: { data: { id: 'answer-2', role: 'ASSISTANT', content: 'Vui lòng liên hệ hỗ trợ.', sources: [] } },
    });
    await chatService.send('Có cửa hàng gần tôi không?', 'conversation-1');
    expect(post).toHaveBeenCalledWith('/chat',
      { message: 'Có cửa hàng gần tôi không?', conversationId: 'conversation-1' },
      { timeout: 130000 });
  });

  it('giữ hội thoại khi đóng và mở lại widget', async () => {
    vi.spyOn(httpClient, 'post').mockResolvedValue({
      data: { data: {
        id: 'answer-1', conversationId: 'conversation-1', role: 'ASSISTANT',
        content: 'Bạn có thể cân nhắc size L [TL1].', sources: [],
      } },
    });
    render(<MemoryRouter><ChatWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Tư vấn mua sắm/i }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Nhập câu hỏi' }),
      { target: { value: '1.7m 58kg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    await waitFor(() => expect(screen.getByText(/cân nhắc size L/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Đóng chat' }));
    fireEvent.click(screen.getByRole('button', { name: /Tư vấn mua sắm/i }));
    expect(screen.getByText('1.7m 58kg')).toBeInTheDocument();
    expect(screen.getByText(/cân nhắc size L/i)).toBeInTheDocument();
  });

  it('ẩn mã tài liệu trong nội dung trả lời', () => {
    render(<MemoryRouter><FormattedChatMessage
      content="Theo bảng size [TL1]."
      sources={[{ documentId: 'size-1', title: 'Bảng size', excerpt: 'Size L',
        citation: 'TL1', url: '/size-guide' }]}
    /></MemoryRouter>);
    expect(screen.getByText('Theo bảng size.')).toBeInTheDocument();
    expect(screen.queryByText('[TL1]')).not.toBeInTheDocument();
  });

  it('không lặp thẻ ảnh và nhiều liên kết cho cùng sản phẩm trong câu trả lời', () => {
    render(<MemoryRouter><FormattedChatMessage
      content={'Có hai mẫu để tham khảo:\n1. **Áo Phông A** — 100.000 đ [SP1]\n2. **Áo Phông B** — 120.000 đ [SP2]'}
      sources={[
        { documentId: 'a', title: 'Áo Phông A', excerpt: '100.000 đ', url: '/products/a', citation: 'SP1' },
        { documentId: 'b', title: 'Áo Phông B', excerpt: '120.000 đ', url: '/products/b', citation: 'SP2' },
      ]}
    /></MemoryRouter>);
    expect(screen.getAllByRole('link', { name: /Áo Phông A/i })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /Áo Phông B/i })).toHaveLength(1);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('hiển thị ảnh sản phẩm và giá ngay tại phần gợi ý sản phẩm khi có nguồn hợp lệ', () => {
    render(<MemoryRouter><FormattedChatMessage
      content={'Dưới 200k có mẫu áo phù hợp:\n1. **Áo Nỉ Basic Vải Xốp Loose L.3.7795**\n- Màu sắc: Tiêu, Trắng, Đen'}
      sources={[
        {
          documentId: 'p-7795',
          title: 'Áo Nỉ Basic Vải Xốp Loose L.3.7795',
          excerpt: '119.000 đ • Màu: Tiêu, Trắng, Đen',
          url: '/products/ao-ni-basic-vai-xop-loose-l37795',
          imageUrl: '/images/products/ao-ni-7795.jpg',
          citation: 'SP1',
        },
      ]}
    /></MemoryRouter>);
    const img = screen.getByRole('img', { name: /Áo Nỉ Basic Vải Xốp Loose L.3.7795/i });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', '/images/products/ao-ni-7795.jpg');
    expect(screen.getByText('119.000 đ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Áo Nỉ Basic Vải Xốp Loose L.3.7795/i })).toBeInTheDocument();
  });

  it('liên kết cả ảnh và tên khi AI trả tiêu đề không đánh số hoặc có dấu Markdown', () => {
    const a = 'Áo Nỉ Hình Thêu To Loose L.3.7775';
    const b = 'Áo Sơ Mi Cộc Loose L.3.4929';
    const { container } = render(<MemoryRouter><FormattedChatMessage
      content={'**[' + a + '] [SP1]**  \n- Giá bán: 269.000 đ\n[' + b + ']_ [SP2]\n- Giá bán: 229.000 đ'}
      sources={[
        { documentId: 'b', title: b, url: '/products/4929', imageUrl: '/4929.jpg', citation: 'SP2' },
        { documentId: 'a', title: a, url: '/products/7775', imageUrl: '/7775.jpg', citation: 'SP1' },
      ]}
    /></MemoryRouter>);
    for (const [name, code] of [[a, '7775'], [b, '4929']]) {
      const link = screen.getByText(name).closest('a');
      expect(link).toHaveAttribute('href', '/products/' + code);
      const img = screen.getByRole('img', { name });
      expect(img.closest('a')).toBe(link);
      expect(img).toHaveAttribute('src', '/' + code + '.jpg');
    }
    expect(container.textContent).not.toMatch(/[\[\]*_]|SP\d/);
    expect(screen.getByText('269.000 đ')).toBeInTheDocument();
    expect(screen.getByText('229.000 đ')).toBeInTheDocument();
  });

  it('giữ mô tả và không tạo liên kết sai khi chỉ trùng mã nguồn', () => {
    render(<MemoryRouter><FormattedChatMessage
      content={'Áo Polo phối với quần jeans.\n1. [Áo khác] [SP1]\nÁo Polo'}
      sources={[{ documentId: 'a', title: 'Áo Polo', url: '/products/polo', citation: 'SP1' }]}
    /></MemoryRouter>);
    expect(screen.getByText('Áo Polo phối với quần jeans.')).toBeInTheDocument();
    expect(screen.getByText('1. Áo khác')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('gắn ảnh vào tên sản phẩm trong ngoặc vuông và ẩn mã nguồn sản phẩm khỏi câu trả lời', () => {
    const { container } = render(<MemoryRouter><FormattedChatMessage
      content={'Có ba mẫu áo [SP1, SP2, SP3].\n1. [Áo Polo Regular L.4.3467] [SP3]\n- Giá bán: 199.000 đ\n- Điểm nổi bật: Dễ phối đồ (SP1, SP2, SP3) [SP3](/products/polo)'}
      sources={[{
        documentId: 'polo',
        citation: 'SP3',
        title: 'Áo Polo Regular L.4.3467',
        excerpt: '199.000 đ',
        imageUrl: '/images/polo.jpg',
        url: '/products/polo',
      }]}
    /></MemoryRouter>);
    expect(screen.getByText('Có ba mẫu áo.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Áo Polo Regular L.4.3467' })).toHaveAttribute('src', '/images/polo.jpg');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByText('199.000 đ')).toHaveLength(1);
    expect(screen.getByText('Dễ phối đồ')).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/SP[1-3]/);
  });

  it('liệt kê đầy đủ nguồn ở cuối, gồm cả sản phẩm đã có ảnh trong nội dung', async () => {
    vi.spyOn(httpClient, 'post').mockResolvedValue({
      data: { data: {
        id: 'answer-sources', role: 'ASSISTANT',
        content: 'Mình gợi ý các mẫu sau [SP1, SP2].\n1. **Áo Polo A** [SP1]\nBạn có thể xem thêm bảng size [TL1].',
        sources: [
          { documentId: 'a', title: 'Áo Polo A', url: '/products/a', imageUrl: '/images/a.jpg', citation: 'SP1' },
          { documentId: 'b', title: 'Áo Polo B', url: '/products/b', citation: 'SP2' },
          { documentId: 'guide', title: 'Bảng size', url: '/size-guide', citation: 'TL1' },
        ],
      } },
    });
    const { container } = render(<MemoryRouter><ChatWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Tư vấn mua sắm/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý áo đẹp' }));
    const sources = await screen.findByRole('region', { name: 'Nguồn tham khảo' });
    expect(within(sources).getAllByRole('link')).toHaveLength(3);
    expect(within(sources).getByRole('link', { name: 'Áo Polo A' })).toHaveAttribute('href', '/products/a');
    expect(within(sources).getByRole('link', { name: 'Bảng size' })).toHaveAttribute('href', '/size-guide');
    const inlineImage = screen.getByRole('img', { name: 'Áo Polo A' });
    expect(sources.contains(inlineImage)).toBe(false);
    expect(inlineImage.compareDocumentPosition(sources) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container).not.toHaveTextContent(/\b(?:SP|TL)\d+\b/);
  });
});
