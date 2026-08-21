import '../entities/user_profile.dart';

abstract class ProfileRepository {
  Future<UserProfile> fetchProfile();

  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  });

  Future<String> uploadImage(String filePath);
}
