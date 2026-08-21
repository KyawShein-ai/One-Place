import type { Request, Response } from 'express';
import { UserService } from './user.service';

export class UserController {
  constructor(private readonly userService: UserService) {}

  getProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = req.currentUserDoc
      ? this.userService.toProfile(req.currentUserDoc)
      : await this.userService.getById(req.user!.sub);
    res.status(200).json({ success: true, data: profile });
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    const profile = await this.userService.updateProfile(req.user!.sub, req.body);
    res.status(200).json({ success: true, data: profile });
  };
}
