import 'package:flutter/material.dart';

class StoreMapControls extends StatelessWidget {
  const StoreMapControls({
    super.key,
    required this.onMyLocation,
    required this.onZoomIn,
    required this.onZoomOut,
  });

  final VoidCallback onMyLocation;
  final VoidCallback onZoomIn;
  final VoidCallback onZoomOut;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _MapControlButton(
          icon: Icons.gps_fixed,
          label: 'My Location',
          onPressed: onMyLocation,
        ),
        const SizedBox(height: 10),
        _MapControlButton(
          icon: Icons.add,
          label: 'Zoom in',
          onPressed: onZoomIn,
        ),
        const SizedBox(height: 10),
        _MapControlButton(
          icon: Icons.remove,
          label: 'Zoom out',
          onPressed: onZoomOut,
        ),
      ],
    );
  }
}

class _MapControlButton extends StatelessWidget {
  const _MapControlButton({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      child: Material(
        color: Colors.white,
        elevation: 2,
        shadowColor: Colors.black.withValues(alpha: 0.16),
        shape: const CircleBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed,
          customBorder: const CircleBorder(),
          child: SizedBox(
            width: 44,
            height: 44,
            child: Icon(icon, size: 20, color: const Color(0xFF1F2937)),
          ),
        ),
      ),
    );
  }
}
