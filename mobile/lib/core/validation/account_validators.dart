class AccountValidators {
  AccountValidators._();

  static const Set<String> _blockedDisposableEmailDomains = {
    '10minutemail.com',
    'guerrillamail.com',
    'mailinator.com',
    'tempmail.com',
  };

  static final RegExp _emailPattern = RegExp(
    r"^(?!.*\.\.)[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$",
    caseSensitive: false,
  );
  static final RegExp _myanmarPhonePattern = RegExp(r'^959\d{7,9}$');
  static final RegExp _specialCharacterPattern = RegExp(r'[^A-Za-z0-9]');
  static const Set<String> _commonWeakPasswords = {
    '12345678',
    'aaaaaaaa',
    'password',
    'password123',
    'qwerty123',
  };

  static String normalizeEmail(String value) => value.trim().toLowerCase();

  static String? validateEmail(String? value) {
    final normalized = normalizeEmail(value ?? '');
    if (normalized.isEmpty) {
      return 'Email is required.';
    }
    if (!_emailPattern.hasMatch(normalized)) {
      return 'Enter a valid email address.';
    }

    final parts = normalized.split('@');
    final domain = parts.length == 2 ? parts[1] : '';
    final isBlocked = _blockedDisposableEmailDomains.any(
      (blocked) => domain == blocked || domain.endsWith('.$blocked'),
    );
    if (isBlocked) {
      return 'Disposable email addresses are not allowed.';
    }

    return null;
  }

  static String normalizeMyanmarPhone(String value) {
    final sanitized = value.trim().replaceAll(RegExp(r'[\s\-()+]'), '');
    if (sanitized.startsWith('09')) {
      return '959${sanitized.substring(2)}';
    }
    if (sanitized.startsWith('959')) {
      return sanitized;
    }
    return sanitized;
  }

  static String? validateMyanmarPhone(String? value) {
    final rawValue = value ?? '';
    if (rawValue.trim().isEmpty) {
      return 'Phone number is required.';
    }

    final normalized = normalizeMyanmarPhone(rawValue);
    if (!_myanmarPhonePattern.hasMatch(normalized)) {
      return 'Enter a valid Myanmar phone number.';
    }

    return null;
  }

  static String? validateStrongPassword(String? value) {
    final password = value ?? '';
    if (password.length < 8) {
      return 'Password must be at least 8 characters.';
    }
    if (!RegExp(r'[a-z]').hasMatch(password)) {
      return 'Password must include a lowercase letter.';
    }
    if (!RegExp(r'[A-Z]').hasMatch(password)) {
      return 'Password must include an uppercase letter.';
    }
    if (!RegExp(r'[0-9]').hasMatch(password)) {
      return 'Password must include a number.';
    }
    if (!_specialCharacterPattern.hasMatch(password)) {
      return 'Password must include a special character.';
    }

    final lowered = password.toLowerCase();
    if (_commonWeakPasswords.contains(lowered) ||
        RegExp(r'^(.)\1+$').hasMatch(password)) {
      return 'Password is too weak. Choose a stronger password.';
    }

    return null;
  }

  static String? validateFullName(String? value) {
    if ((value ?? '').trim().length < 2) {
      return 'Enter your full name.';
    }
    return null;
  }
}
