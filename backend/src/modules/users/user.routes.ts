import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { UserController } from './user.controller';
import { UserRepository } from './user.repository';
import { UserService } from './user.service';
import { updateProfileSchema } from './user.schemas';

const userRepository = new UserRepository();
const userService = new UserService(userRepository);
const userController = new UserController(userService);

export const userRouter = Router();

userRouter.get('/profile', authenticate, requireActiveAccount, requireVerifiedEmail, userController.getProfile);
userRouter.patch('/profile', authenticate, requireActiveAccount, requireVerifiedEmail, validate(updateProfileSchema), userController.updateProfile);
