import avatarCreatorOne from '../assets/images/avatar_creator_one_1796325248010.jpg';
import feedFashionLookbook from '../assets/images/feed_fashion_lookbook_1797938461764.jpg';
import feedRooftopNight from '../assets/images/feed_rooftop_night_1797938458937.jpg';
import feedStreetMarket from '../assets/images/feed_street_market_1796325246859.jpg';
import feedStudioWorkspace from '../assets/images/feed_studio_workspace_1796325245461.jpg';
import reelCitySkate from '../assets/images/reel_city_skate_1796325246570.jpg';
import reelCulinaryPour from '../assets/images/reel_culinary_pour_1796325247749.jpg';

export interface ShowcasePost {
  id: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  authorLocation: string;
  mediaType: 'photo' | 'video';
  mediaUrl: string;
  caption: string;
  category: 'Moment' | 'Reel' | 'Update';
  likesCount: number;
  commentsCount: number;
  timeLabel: string;
  audioLabel?: string;
}

export const SHOWCASE_POSTS: ShowcasePost[] = [
  {
    id: 'showcase_rooftop_1',
    authorName: 'Tunde Adeyemi',
    authorHandle: 'tunde_lagos',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Lagos · Lekki Phase 1',
    mediaType: 'photo',
    mediaUrl: feedRooftopNight,
    caption:
      'Sunset grills, cold drinks, and the whole squad back on the rooftop. Split the bill in one tap right inside our group chat.',
    category: 'Moment',
    likesCount: 418,
    commentsCount: 34,
    timeLabel: '1h',
  },
  {
    id: 'showcase_fashion_2',
    authorName: 'Zainab Bello',
    authorHandle: 'zainab_style',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Abuja · Maitama',
    mediaType: 'photo',
    mediaUrl: feedFashionLookbook,
    caption:
      'New emerald linen drop is finally out for morning studio runs. DM for sizes or scan my QR card for instant pickup.',
    category: 'Update',
    likesCount: 362,
    commentsCount: 27,
    timeLabel: '3h',
  },
  {
    id: 'showcase_market_1',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Lagos · Victoria Island',
    mediaType: 'photo',
    mediaUrl: feedStreetMarket,
    caption:
      'Friday night market run with the crew — split the whole table instantly on JN Wallet in two taps. Zero cash, zero hassle.',
    category: 'Moment',
    likesCount: 284,
    commentsCount: 19,
    timeLabel: '6h',
  },
  {
    id: 'showcase_studio_2',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Lagos · Victoria Island',
    mediaType: 'photo',
    mediaUrl: feedStudioWorkspace,
    caption:
      'Morning design sprint setup before client invoices settle. Clean desk, pour-over coffee, and quiet focus.',
    category: 'Update',
    likesCount: 142,
    commentsCount: 8,
    timeLabel: '9h',
  },
];

export const SHOWCASE_REELS: ShowcasePost[] = [
  {
    id: 'showcase_reel_skate',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Coastline Promenade',
    mediaType: 'video',
    mediaUrl: reelCitySkate,
    caption: 'Golden hour longboard session along the oceanfront boardwalk. Weekend energy unlocked.',
    category: 'Reel',
    likesCount: 1420,
    commentsCount: 64,
    timeLabel: '1h',
    audioLabel: 'Original Sound · Sunset Coastline',
  },
  {
    id: 'showcase_reel_coffee',
    authorName: 'Amara Okafor',
    authorHandle: 'amara_creates',
    authorAvatar: avatarCreatorOne,
    authorLocation: 'Travertine Roastery',
    mediaType: 'video',
    mediaUrl: reelCulinaryPour,
    caption: 'Double shot espresso over chilled oat milk — paid via QR at the bar in 3 seconds.',
    category: 'Reel',
    likesCount: 892,
    commentsCount: 31,
    timeLabel: '4h',
    audioLabel: 'Original Sound · Morning Brew',
  },
];
