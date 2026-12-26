// src/adapters/repositories/notification.repository.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Notification } from '@modules/core/entities/notification.entity';
import { User } from '@modules/core/entities/user.entity';
import { NotificationType } from 'src/types/enums';

@Injectable()

export class NotificationRepository extends Repository<Notification> {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
    private readonly entityManager: EntityManager,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    
  ) {
    super(notificationRepository.target, notificationRepository.manager, notificationRepository.queryRunner);
  }
private static readonly OWNED = '("userId" = :ownerId OR "adminId" = :ownerId)';

  // Clean, explicit create used by the notifier
  async createNotification(data: Partial<Notification>, entityManager?: EntityManager): Promise<Notification> {
    const manager = entityManager || this.entityManager;
    const notification = manager.create(Notification, data);
    return manager.save(Notification, notification);
  }

  async findUnreadByUserId(userId: string): Promise<Notification[]> {
    return this.find({ where: { userId, isRead: false }, order: { createdAt: 'DESC' } });
  }

async markAllReadByUserId(ownerId: string): Promise<void> {
  await this.createQueryBuilder()
    .update()
    .set({ isRead: true })
    .where(NotificationRepository.OWNED, { ownerId })
    .andWhere('"isRead" = false')
    .execute();
}

async markOneAsRead(notificationId: string, ownerId: string): Promise<void> {
  const { affected } = await this.createQueryBuilder()
    .update()
    .set({ isRead: true })
    .where('id = :notificationId', { notificationId })
    .andWhere(NotificationRepository.OWNED, { ownerId })
    .execute();
  if (!affected) throw new NotFoundException('Notification not found');
}
  async getNotificationsByUserId(userId: string): Promise<Notification[]> {
    
    return this.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

/** Delete all of this account's notifications. */
async deleteNotificationByUserId(ownerId: string): Promise<void> {
  await this.createQueryBuilder()
    .delete()
    .where(NotificationRepository.OWNED, { ownerId })
    .execute();
}

async deleteOneNotification(notificationId: string, ownerId: string): Promise<void> {
  const { affected } = await this.createQueryBuilder()
    .delete()
    .where('id = :notificationId', { notificationId })
    .andWhere(NotificationRepository.OWNED, { ownerId })
    .execute();
  if (!affected) throw new NotFoundException('Notification not found');
}

async getAnnouncements(): Promise<Notification[]> {
  return this.find({
    where: { type: NotificationType.ANNOUNCEMENT },
    order: { createdAt: 'DESC' },
  });
}

}

