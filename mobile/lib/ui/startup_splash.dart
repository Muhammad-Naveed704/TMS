import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'design.dart';

class StartupSplash extends StatefulWidget {
  const StartupSplash({super.key});

  @override
  State<StartupSplash> createState() => _StartupSplashState();
}

class _StartupSplashState extends State<StartupSplash>
    with SingleTickerProviderStateMixin {
  late final AnimationController motion = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1900),
  )..repeat();

  @override
  void dispose() {
    motion.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: const Color(0xFFEAF5F1),
    body: Center(
      child: AnimatedBuilder(
        animation: motion,
        builder: (context, _) => Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: 174,
              height: 174,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  for (var index = 0; index < 2; index++)
                    Opacity(
                      opacity: (1 - ((motion.value + index * .5) % 1)) * .22,
                      child: Transform.scale(
                        scale: .72 + ((motion.value + index * .5) % 1) * .95,
                        child: Container(
                          width: 150,
                          height: 150,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: forest, width: 2),
                          ),
                        ),
                      ),
                    ),
                  Transform.scale(
                    scale: 1 + math.sin(motion.value * math.pi * 2) * .025,
                    child: Container(
                      padding: const EdgeInsets.all(11),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(32),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x2C0F5448),
                            blurRadius: 26,
                            offset: Offset(0, 12),
                          ),
                        ],
                      ),
                      child: const BrandMark(size: 94),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 25),
            const Text(
              'FleetPulse',
              style: TextStyle(
                color: pine,
                fontSize: 32,
                fontWeight: FontWeight.w800,
                letterSpacing: -1.2,
              ),
            ),
            const SizedBox(height: 3),
            const Text(
              'TRANSPORT MANAGEMENT SYSTEM',
              style: TextStyle(
                color: muted,
                fontSize: 10,
                fontWeight: FontWeight.w700,
                letterSpacing: 2.2,
              ),
            ),
            const SizedBox(height: 27),
            SizedBox(
              width: 150,
              height: 4,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: Stack(
                  children: [
                    const ColoredBox(color: Color(0xFFD0E6DD)),
                    Align(
                      alignment: Alignment(-1 + motion.value * 2, 0),
                      child: Container(
                        width: 42,
                        decoration: BoxDecoration(
                          color: forest,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
