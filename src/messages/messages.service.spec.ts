import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { MessagesService } from './messages.service';

describe('MessagesService unread count', () => {
  const prisma = {
    conversation: {
      findMany: jest.fn(),
    },
    message: {
      count: jest.fn(),
    },
  };
  let service: MessagesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MessagesService(
      prisma as unknown as PrismaService,
      {} as EventEmitter2,
    );
  });

  it('counts unread incoming messages only in the current user conversations', async () => {
    prisma.conversation.findMany.mockResolvedValue([
      { id: 'conversation-1' },
      { id: 'conversation-2' },
    ]);
    prisma.message.count.mockResolvedValue(3);

    await expect(service.getUnreadCount('user-1')).resolves.toEqual({
      count: 3,
    });
    expect(prisma.conversation.findMany).toHaveBeenCalledWith({
      where: { participants: { has: 'user-1' } },
      select: { id: true },
    });
    expect(prisma.message.count).toHaveBeenCalledWith({
      where: {
        conversationId: { in: ['conversation-1', 'conversation-2'] },
        senderId: { not: 'user-1' },
        isRead: false,
      },
    });
  });

  it('returns zero when no conversations have been started', async () => {
    prisma.conversation.findMany.mockResolvedValue([]);
    prisma.message.count.mockResolvedValue(0);

    await expect(service.getUnreadCount('user-1')).resolves.toEqual({
      count: 0,
    });
    expect(prisma.message.count).toHaveBeenCalledWith({
      where: {
        conversationId: { in: [] },
        senderId: { not: 'user-1' },
        isRead: false,
      },
    });
  });
});
