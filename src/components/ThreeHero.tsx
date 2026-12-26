// src/components/ThreeHero.tsx
"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function ThreeHero() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const lowPowerDevice =
      window.matchMedia("(max-width: 768px), (prefers-reduced-motion: reduce)").matches ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
      ("deviceMemory" in navigator && (navigator as Navigator & { deviceMemory?: number }).deviceMemory! <= 4);
    if (lowPowerDevice) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    mount.appendChild(renderer.domElement);

    const geometry = new THREE.BufferGeometry();
    const particlesCount = 700;
    const posArray = new Float32Array(particlesCount * 3);
    
    for(let i = 0; i < particlesCount * 3; i++) {
        posArray[i] = (Math.random() - 0.5) * 10;
    }
    
    geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));

    const material = new THREE.PointsMaterial({
        size: 0.02,
        color: 0xffffff,
        transparent: true,
        opacity: 0.4,
    });
    
    const particlesMesh = new THREE.Points(geometry, material);
    scene.add(particlesMesh);
    camera.position.z = 3;

    let mouseX = 0;
    let mouseY = 0;
    const handleMouseMove = (event: MouseEvent) => {
        mouseX = (event.clientX / window.innerWidth) - 0.5;
        mouseY = (event.clientY / window.innerHeight) - 0.5;
    };
    window.addEventListener('mousemove', handleMouseMove);

    let isVisible = true;
    let isRunning = false;
    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      if (isVisible) startAnimation();
      else stopAnimation();
    });
    observer.observe(mount);

    const startTime = performance.now();
    let animationFrameId: number;

    // INNOVATION: Declare target vectors OUTSIDE the loop to prevent memory leaks
    const targetRotation = new THREE.Vector2();

    let lastRender = 0;
    const animate = (now: number) => {
        if (!isRunning) return;
        animationFrameId = requestAnimationFrame(animate);
        if (!isVisible || now - lastRender < 33) return;
        lastRender = now;

        const elapsedTime = (performance.now() - startTime) * 0.001;
        particlesMesh.rotation.y = elapsedTime * 0.05;
        
        targetRotation.set(
          particlesMesh.rotation.x + (mouseY * 0.5 - particlesMesh.rotation.x) * 0.05,
          particlesMesh.rotation.y + (mouseX * 0.5 - particlesMesh.rotation.y) * 0.05
        );

        particlesMesh.rotation.x = targetRotation.x;
        particlesMesh.rotation.y = targetRotation.y;

        renderer.render(scene, camera);
    };

    const startAnimation = () => {
      if (isRunning) return;
      isRunning = true;
      animationFrameId = requestAnimationFrame(animate);
    };
    const stopAnimation = () => {
      isRunning = false;
      cancelAnimationFrame(animationFrameId);
    };

    startAnimation();

    const handleResize = () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
        observer.disconnect();
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('resize', handleResize);
        stopAnimation();
        mount.removeChild(renderer.domElement);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
    };
  }, []);

  return (
    <div 
      ref={mountRef} 
      style={{ 
        position: 'absolute', 
        top: 0, 
        left: 0, 
        width: '100%', 
        height: '100%', 
        zIndex: -1, 
        pointerEvents: 'none' 
      }} 
    />
  );
}
