"use client";

import { useEffect, useState } from "react";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay, EffectFade, Navigation, Pagination, Parallax } from "swiper/modules";
import "swiper/css";
import "swiper/css/pagination";
import "swiper/css/navigation";
import "swiper/css/effect-fade";
import Image from "next/image";

const fallbackBanners = [
    {
        id: "legacy-scholarship-exam",
        title: "Determined Minds at the Scholarship Examination Hall",
        sub_title: "Welcome To Our club",
        link: "/auth/signin",
        image_path: "/static/images/banner/scholarship-exam.jpg",
    },
    {
        id: "legacy-exam-ceremony",
        title: "Scholarship Exam Completion Ceremony",
        sub_title: "Welcome To Our club",
        link: "/auth/signin",
        image_path: "/static/images/banner/banner0.jpeg",
    },
    {
        id: "legacy-award-ceremony",
        title: "Scholarship Award Presentation Ceremony",
        sub_title: "Welcome To Our club",
        link: "/auth/signin",
        image_path: "/static/images/banner/b1.jpeg",
    },
    {
        id: "legacy-cricket-news",
        title: "Destination for world Cricket News",
        sub_title: "Welcome To Our club",
        link: "/auth/signin",
        image_path: "/static/images/test.jpeg",
    },
];

export default function Banner() {
    const [banners, setBanners] = useState(fallbackBanners);

    useEffect(() => {
        let isCurrent = true;

        async function loadBanners() {
            try {
                const response = await fetch("/api/banner", { cache: "no-store" });
                if (!response.ok) throw new Error(`Banner request failed (${response.status})`);
                const data = await response.json();
                if (isCurrent) setBanners(Array.isArray(data.banners) ? data.banners : []);
            } catch (error) {
                console.error("Unable to load homepage banners:", error);
            }
        }

        loadBanners();
        return () => {
            isCurrent = false;
        };
    }, []);

    if (banners.length === 0) return null;

    const hasMultipleBanners = banners.length > 1;

    return (
        <section className="banner-section" aria-label="Homepage banners">
            <Swiper
                style={{
                    "--swiper-navigation-color": "white",
                    "--swiper-pagination-color": "white",
                }}
                speed={600}
                parallax
                spaceBetween={10}
                centeredSlides
                loop={hasMultipleBanners}
                effect="fade"
                autoplay={hasMultipleBanners ? {
                    delay: 5000,
                    disableOnInteraction: false,
                } : false}
                pagination={hasMultipleBanners ? { clickable: true } : false}
                navigation={hasMultipleBanners}
                modules={[Autoplay, Parallax, Pagination, Navigation, EffectFade]}
                className="mySwiper swipe-card"
            >
                {banners.map((banner, index) => (
                    <SwiperSlide key={banner.id}>
                        <div className="slide">
                            <Image
                                className="banner-slide-image"
                                src={banner.image_path}
                                alt=""
                                fill
                                sizes="100vw"
                                priority={index === 0}
                            />
                            <div className="banner-content" data-swiper-parallax="-300">
                                <span className="pretitle">{banner.sub_title || "Welcome To Our club"}</span>
                                <h1 className="banner-heading">{banner.title}</h1>
                                {banner.link && (
                                    <a
                                        className="cmn-button cmn-button--secondary text-light"
                                        href={banner.link}
                                    >
                                        See more
                                    </a>
                                )}
                            </div>
                        </div>
                    </SwiperSlide>
                ))}
            </Swiper>
        </section>
    );
}
