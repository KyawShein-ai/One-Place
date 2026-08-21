import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../controllers/auth_controller.dart';
import 'reset_password_screen.dart';

class VerifyOtpScreen extends StatefulWidget {
  const VerifyOtpScreen({super.key, required this.email});

  final String email;

  @override
  State<VerifyOtpScreen> createState() => _VerifyOtpScreenState();
}

class _VerifyOtpScreenState extends State<VerifyOtpScreen> {
  static const int _resendSeconds = 60;

  late final AuthController _controller;
  final _formKey = GlobalKey<FormState>();
  final _otpController = TextEditingController();
  Timer? _timer;
  int _secondsRemaining = _resendSeconds;

  @override
  void initState() {
    super.initState();
    _controller = AuthController(
      AppDependencies.createAuthRepository(),
      sessionManager: AppDependencies.sessionManager,
    );
    _controller.addListener(_onControllerUpdate);
    _startCountdown();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.removeListener(_onControllerUpdate);
    _controller.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _onControllerUpdate() {
    if (!mounted) {
      return;
    }

    setState(() {});

    if (_controller.errorMessage != null) {
      AppFeedback.showError(context, _controller.errorMessage!);
      _controller.clearError();
    }
  }

  void _startCountdown() {
    _timer?.cancel();
    setState(() => _secondsRemaining = _resendSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_secondsRemaining <= 1) {
        timer.cancel();
        setState(() => _secondsRemaining = 0);
        return;
      }
      setState(() => _secondsRemaining -= 1);
    });
  }

  Future<void> _verifyOtp() async {
    if (!_formKey.currentState!.validate()) {
      return;
    }

    final resetToken = await _controller.verifyPasswordResetOtp(
      email: AccountValidators.normalizeEmail(widget.email),
      otp: _otpController.text.trim(),
    );

    if (!mounted || resetToken == null) {
      return;
    }

    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ResetPasswordScreen(
          email: AccountValidators.normalizeEmail(widget.email),
          resetToken: resetToken,
        ),
      ),
    );
  }

  Future<void> _resendOtp() async {
    await _controller.resendPasswordResetOtp(
        email: AccountValidators.normalizeEmail(widget.email));
    if (!mounted || _controller.errorMessage != null) {
      return;
    }

    AppFeedback.showSuccess(context, 'A new verification code has been sent.');
    _startCountdown();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify Code')),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Verify your code',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 8),
              Text(
                'Enter the 6-digit verification code sent to ${widget.email}.',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _otpController,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _verifyOtp(),
                maxLength: 6,
                decoration:
                    const InputDecoration(labelText: 'Verification code'),
                validator: (value) {
                  final trimmed = value?.trim() ?? '';
                  final regex = RegExp(r'^\d{6}$');
                  if (!regex.hasMatch(trimmed)) {
                    return 'Enter a valid 6-digit code.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 20),
              LoadingButton(
                isLoading: _controller.isLoading,
                onPressed: _verifyOtp,
                label: 'Verify code',
              ),
              const SizedBox(height: 12),
              TextButton(
                onPressed: _secondsRemaining == 0 && !_controller.isLoading
                    ? _resendOtp
                    : null,
                child: Text(
                  _secondsRemaining == 0
                      ? 'Resend code'
                      : 'Resend code in ${_secondsRemaining}s',
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
