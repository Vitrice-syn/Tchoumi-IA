import { Language } from '../types';

export interface CountryDialOption {
  iso: string;
  dial: string;
  nameFr: string;
  nameEn: string;
  flag: string;
  minDigits: number;
  maxDigits: number;
  /** Optional leading digit prefixes for local subscriber number (after country code) */
  startsWith?: string[];
  /** Whether a domestic trunk '0' prefix can appear after +dial or in local input (NOT kept for CI 10-digit numbers) */
  stripLeadingZero?: boolean;
  example: string;
}

const RAW_COUNTRIES: CountryDialOption[] = [
  { iso: 'CM', dial: '+237', nameFr: 'Cameroun', nameEn: 'Cameroon', flag: '🇨🇲', minDigits: 9, maxDigits: 9, startsWith: ['6', '2'], example: '677 20 10 28' },
  { iso: 'AF', dial: '+93', nameFr: 'Afghanistan', nameEn: 'Afghanistan', flag: '🇦🇫', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '70 123 4567' },
  { iso: 'ZA', dial: '+27', nameFr: 'Afrique du Sud', nameEn: 'South Africa', flag: '🇿🇦', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '82 123 4567' },
  { iso: 'AL', dial: '+355', nameFr: 'Albanie', nameEn: 'Albania', flag: '🇦🇱', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '67 212 3456' },
  { iso: 'DZ', dial: '+213', nameFr: 'Algérie', nameEn: 'Algeria', flag: '🇩🇿', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '551 23 45 67' },
  { iso: 'DE', dial: '+49', nameFr: 'Allemagne', nameEn: 'Germany', flag: '🇩🇪', minDigits: 10, maxDigits: 12, stripLeadingZero: true, example: '151 23456789' },
  { iso: 'AD', dial: '+376', nameFr: 'Andorre', nameEn: 'Andorra', flag: '🇦🇩', minDigits: 6, maxDigits: 9, example: '312 345' },
  { iso: 'AO', dial: '+244', nameFr: 'Angola', nameEn: 'Angola', flag: '🇦🇴', minDigits: 9, maxDigits: 9, example: '923 123 456' },
  { iso: 'AG', dial: '+1268', nameFr: 'Antigua-et-Barbuda', nameEn: 'Antigua and Barbuda', flag: '🇦🇬', minDigits: 7, maxDigits: 7, example: '464 1234' },
  { iso: 'SA', dial: '+966', nameFr: 'Arabie saoudite', nameEn: 'Saudi Arabia', flag: '🇸🇦', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '50 123 4567' },
  { iso: 'AR', dial: '+54', nameFr: 'Argentine', nameEn: 'Argentina', flag: '🇦🇷', minDigits: 10, maxDigits: 11, stripLeadingZero: true, example: '9 11 2345 6789' },
  { iso: 'AM', dial: '+374', nameFr: 'Arménie', nameEn: 'Armenia', flag: '🇦🇲', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '77 123456' },
  { iso: 'AU', dial: '+61', nameFr: 'Australie', nameEn: 'Australia', flag: '🇦🇺', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '412 345 678' },
  { iso: 'AT', dial: '+43', nameFr: 'Autriche', nameEn: 'Austria', flag: '🇦🇹', minDigits: 10, maxDigits: 13, stripLeadingZero: true, example: '664 1234567' },
  { iso: 'AZ', dial: '+994', nameFr: 'Azerbaïdjan', nameEn: 'Azerbaijan', flag: '🇦🇿', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '50 123 45 67' },
  { iso: 'BS', dial: '+1242', nameFr: 'Bahamas', nameEn: 'Bahamas', flag: '🇧🇸', minDigits: 7, maxDigits: 7, example: '359 1234' },
  { iso: 'BH', dial: '+973', nameFr: 'Bahreïn', nameEn: 'Bahrain', flag: '🇧🇭', minDigits: 8, maxDigits: 8, example: '3600 1234' },
  { iso: 'BD', dial: '+880', nameFr: 'Bangladesh', nameEn: 'Bangladesh', flag: '🇧🇩', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '1812 345678' },
  { iso: 'BB', dial: '+1246', nameFr: 'Barbade', nameEn: 'Barbados', flag: '🇧🇧', minDigits: 7, maxDigits: 7, example: '250 1234' },
  { iso: 'BE', dial: '+32', nameFr: 'Belgique', nameEn: 'Belgium', flag: '🇧🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '470 12 34 56' },
  { iso: 'BZ', dial: '+501', nameFr: 'Belize', nameEn: 'Belize', flag: '🇧🇿', minDigits: 7, maxDigits: 7, example: '622 1234' },
  { iso: 'BJ', dial: '+229', nameFr: 'Bénin', nameEn: 'Benin', flag: '🇧🇯', minDigits: 8, maxDigits: 10, example: '01 97 12 34 56' },
  { iso: 'BT', dial: '+975', nameFr: 'Bhoutan', nameEn: 'Bhutan', flag: '🇧🇹', minDigits: 8, maxDigits: 8, example: '17 12 34 56' },
  { iso: 'BY', dial: '+375', nameFr: 'Biélorussie', nameEn: 'Belarus', flag: '🇧🇾', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '29 491 19 11' },
  { iso: 'BO', dial: '+591', nameFr: 'Bolivie', nameEn: 'Bolivia', flag: '🇧🇴', minDigits: 8, maxDigits: 8, example: '712 34567' },
  { iso: 'BA', dial: '+387', nameFr: 'Bosnie-Herzégovine', nameEn: 'Bosnia and Herzegovina', flag: '🇧🇦', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '61 123 456' },
  { iso: 'BW', dial: '+267', nameFr: 'Botswana', nameEn: 'Botswana', flag: '🇧🇼', minDigits: 8, maxDigits: 8, example: '71 123 456' },
  { iso: 'BR', dial: '+55', nameFr: 'Brésil', nameEn: 'Brazil', flag: '🇧🇷', minDigits: 10, maxDigits: 11, example: '11 96123 4567' },
  { iso: 'BN', dial: '+673', nameFr: 'Brunei', nameEn: 'Brunei', flag: '🇧🇳', minDigits: 7, maxDigits: 7, example: '712 3456' },
  { iso: 'BG', dial: '+359', nameFr: 'Bulgarie', nameEn: 'Bulgaria', flag: '🇧🇬', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '88 123 4567' },
  { iso: 'BF', dial: '+226', nameFr: 'Burkina Faso', nameEn: 'Burkina Faso', flag: '🇧🇫', minDigits: 8, maxDigits: 8, startsWith: ['5', '6', '7', '0', '2'], example: '70 12 34 56' },
  { iso: 'BI', dial: '+257', nameFr: 'Burundi', nameEn: 'Burundi', flag: '🇧🇮', minDigits: 8, maxDigits: 8, example: '79 12 34 56' },
  { iso: 'KH', dial: '+855', nameFr: 'Cambodge', nameEn: 'Cambodia', flag: '🇰🇭', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '12 345 678' },
  { iso: 'CA', dial: '+1', nameFr: 'Canada', nameEn: 'Canada', flag: '🇨🇦', minDigits: 10, maxDigits: 10, example: '514 555 0199' },
  { iso: 'CV', dial: '+238', nameFr: 'Cap-Vert', nameEn: 'Cape Verde', flag: '🇨🇻', minDigits: 7, maxDigits: 7, example: '991 12 34' },
  { iso: 'CL', dial: '+56', nameFr: 'Chili', nameEn: 'Chile', flag: '🇨🇱', minDigits: 9, maxDigits: 9, example: '9 6123 4567' },
  { iso: 'CN', dial: '+86', nameFr: 'Chine', nameEn: 'China', flag: '🇨🇳', minDigits: 11, maxDigits: 11, example: '138 0013 8000' },
  { iso: 'CY', dial: '+357', nameFr: 'Chypre', nameEn: 'Cyprus', flag: '🇨🇾', minDigits: 8, maxDigits: 8, example: '96 123456' },
  { iso: 'CO', dial: '+57', nameFr: 'Colombie', nameEn: 'Colombia', flag: '🇨🇴', minDigits: 10, maxDigits: 10, example: '321 1234567' },
  { iso: 'KM', dial: '+269', nameFr: 'Comores', nameEn: 'Comoros', flag: '🇰🇲', minDigits: 7, maxDigits: 7, example: '321 23 45' },
  { iso: 'CG', dial: '+242', nameFr: 'Congo-Brazzaville', nameEn: 'Republic of the Congo', flag: '🇨🇬', minDigits: 9, maxDigits: 9, startsWith: ['0', '2'], example: '06 123 4567' },
  { iso: 'CD', dial: '+243', nameFr: 'Congo (RDC)', nameEn: 'DR Congo', flag: '🇨🇩', minDigits: 9, maxDigits: 9, stripLeadingZero: true, startsWith: ['8', '9'], example: '81 123 4567' },
  { iso: 'KP', dial: '+850', nameFr: 'Corée du Nord', nameEn: 'North Korea', flag: '🇰🇵', minDigits: 8, maxDigits: 10, stripLeadingZero: true, example: '192 123 4567' },
  { iso: 'KR', dial: '+82', nameFr: 'Corée du Sud', nameEn: 'South Korea', flag: '🇰🇷', minDigits: 9, maxDigits: 10, stripLeadingZero: true, example: '10 2345 6789' },
  { iso: 'CR', dial: '+506', nameFr: 'Costa Rica', nameEn: 'Costa Rica', flag: '🇨🇷', minDigits: 8, maxDigits: 8, example: '8312 3456' },
  { iso: 'CI', dial: '+225', nameFr: "Côte d'Ivoire", nameEn: 'Ivory Coast', flag: '🇨🇮', minDigits: 10, maxDigits: 10, startsWith: ['01', '05', '07', '25', '27'], example: '07 12 34 56 78' },
  { iso: 'HR', dial: '+385', nameFr: 'Croatie', nameEn: 'Croatia', flag: '🇭🇷', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '91 234 5678' },
  { iso: 'CU', dial: '+53', nameFr: 'Cuba', nameEn: 'Cuba', flag: '🇨🇺', minDigits: 8, maxDigits: 8, example: '5 1234567' },
  { iso: 'DK', dial: '+45', nameFr: 'Danemark', nameEn: 'Denmark', flag: '🇩🇰', minDigits: 8, maxDigits: 8, example: '20 12 34 56' },
  { iso: 'DJ', dial: '+253', nameFr: 'Djibouti', nameEn: 'Djibouti', flag: '🇩🇯', minDigits: 8, maxDigits: 8, example: '77 83 10 01' },
  { iso: 'DM', dial: '+1767', nameFr: 'Dominique', nameEn: 'Dominica', flag: '🇩🇲', minDigits: 7, maxDigits: 7, example: '225 1234' },
  { iso: 'EG', dial: '+20', nameFr: 'Égypte', nameEn: 'Egypt', flag: '🇪🇬', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '100 123 4567' },
  { iso: 'AE', dial: '+971', nameFr: 'Émirats arabes unis', nameEn: 'United Arab Emirates', flag: '🇦🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '50 123 4567' },
  { iso: 'EC', dial: '+593', nameFr: 'Équateur', nameEn: 'Ecuador', flag: '🇪🇨', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '99 123 4567' },
  { iso: 'ER', dial: '+291', nameFr: 'Érythrée', nameEn: 'Eritrea', flag: '🇪🇷', minDigits: 7, maxDigits: 7, stripLeadingZero: true, example: '7 123 456' },
  { iso: 'ES', dial: '+34', nameFr: 'Espagne', nameEn: 'Spain', flag: '🇪🇸', minDigits: 9, maxDigits: 9, example: '612 34 56 78' },
  { iso: 'EE', dial: '+372', nameFr: 'Estonie', nameEn: 'Estonia', flag: '🇪🇪', minDigits: 7, maxDigits: 8, example: '5123 4567' },
  { iso: 'SZ', dial: '+268', nameFr: 'Eswatini', nameEn: 'Eswatini', flag: '🇸🇿', minDigits: 8, maxDigits: 8, example: '7612 3456' },
  { iso: 'US', dial: '+1', nameFr: 'États-Unis', nameEn: 'United States', flag: '🇺🇸', minDigits: 10, maxDigits: 10, example: '202 555 0143' },
  { iso: 'ET', dial: '+251', nameFr: 'Éthiopie', nameEn: 'Ethiopia', flag: '🇪🇹', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '91 123 4567' },
  { iso: 'FJ', dial: '+679', nameFr: 'Fidji', nameEn: 'Fiji', flag: '🇫🇯', minDigits: 7, maxDigits: 7, example: '701 2345' },
  { iso: 'FI', dial: '+358', nameFr: 'Finlande', nameEn: 'Finland', flag: '🇫🇮', minDigits: 9, maxDigits: 10, stripLeadingZero: true, example: '41 2345678' },
  { iso: 'FR', dial: '+33', nameFr: 'France', nameEn: 'France', flag: '🇫🇷', minDigits: 9, maxDigits: 9, stripLeadingZero: true, startsWith: ['1', '2', '3', '4', '5', '6', '7', '9'], example: '6 12 34 56 78' },
  { iso: 'GA', dial: '+241', nameFr: 'Gabon', nameEn: 'Gabon', flag: '🇬🇦', minDigits: 8, maxDigits: 8, startsWith: ['0', '6', '7'], example: '06 12 34 56' },
  { iso: 'GM', dial: '+220', nameFr: 'Gambie', nameEn: 'Gambia', flag: '🇬🇲', minDigits: 7, maxDigits: 7, example: '301 2345' },
  { iso: 'GE', dial: '+995', nameFr: 'Géorgie', nameEn: 'Georgia', flag: '🇬🇪', minDigits: 9, maxDigits: 9, example: '555 12 34 56' },
  { iso: 'GH', dial: '+233', nameFr: 'Ghana', nameEn: 'Ghana', flag: '🇬🇭', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '24 123 4567' },
  { iso: 'GR', dial: '+30', nameFr: 'Grèce', nameEn: 'Greece', flag: '🇬🇷', minDigits: 10, maxDigits: 10, example: '691 234 5678' },
  { iso: 'GD', dial: '+1473', nameFr: 'Grenade', nameEn: 'Grenada', flag: '🇬🇩', minDigits: 7, maxDigits: 7, example: '403 1234' },
  { iso: 'GT', dial: '+502', nameFr: 'Guatemala', nameEn: 'Guatemala', flag: '🇬🇹', minDigits: 8, maxDigits: 8, example: '5123 4567' },
  { iso: 'GN', dial: '+224', nameFr: 'Guinée', nameEn: 'Guinea', flag: '🇬🇳', minDigits: 9, maxDigits: 9, startsWith: ['6', '3'], example: '621 12 34 56' },
  { iso: 'GQ', dial: '+240', nameFr: 'Guinée équatoriale', nameEn: 'Equatorial Guinea', flag: '🇬🇶', minDigits: 9, maxDigits: 9, example: '222 123 456' },
  { iso: 'GW', dial: '+245', nameFr: 'Guinée-Bissau', nameEn: 'Guinea-Bissau', flag: '🇬🇼', minDigits: 9, maxDigits: 9, example: '955 012 345' },
  { iso: 'GY', dial: '+592', nameFr: 'Guyana', nameEn: 'Guyana', flag: '🇬🇾', minDigits: 7, maxDigits: 7, example: '609 1234' },
  { iso: 'HT', dial: '+509', nameFr: 'Haïti', nameEn: 'Haiti', flag: '🇭🇹', minDigits: 8, maxDigits: 8, example: '34 10 1234' },
  { iso: 'HN', dial: '+504', nameFr: 'Honduras', nameEn: 'Honduras', flag: '🇭🇳', minDigits: 8, maxDigits: 8, example: '9123 4567' },
  { iso: 'HK', dial: '+852', nameFr: 'Hong Kong', nameEn: 'Hong Kong', flag: '🇭🇰', minDigits: 8, maxDigits: 8, example: '5123 4567' },
  { iso: 'HU', dial: '+36', nameFr: 'Hongrie', nameEn: 'Hungary', flag: '🇭🇺', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '20 123 4567' },
  { iso: 'IN', dial: '+91', nameFr: 'Inde', nameEn: 'India', flag: '🇮🇳', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '98100 12345' },
  { iso: 'ID', dial: '+62', nameFr: 'Indonésie', nameEn: 'Indonesia', flag: '🇮🇩', minDigits: 9, maxDigits: 12, stripLeadingZero: true, example: '812 3456 7890' },
  { iso: 'IQ', dial: '+964', nameFr: 'Irak', nameEn: 'Iraq', flag: '🇮🇶', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '791 234 5678' },
  { iso: 'IR', dial: '+98', nameFr: 'Iran', nameEn: 'Iran', flag: '🇮🇷', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '912 345 6789' },
  { iso: 'IE', dial: '+353', nameFr: 'Irlande', nameEn: 'Ireland', flag: '🇮🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '85 123 4567' },
  { iso: 'IS', dial: '+354', nameFr: 'Islande', nameEn: 'Iceland', flag: '🇮🇸', minDigits: 7, maxDigits: 7, example: '611 1234' },
  { iso: 'IL', dial: '+972', nameFr: 'Israël', nameEn: 'Israel', flag: '🇮🇱', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '50 234 5678' },
  { iso: 'IT', dial: '+39', nameFr: 'Italie', nameEn: 'Italy', flag: '🇮🇹', minDigits: 9, maxDigits: 10, example: '312 345 6789' },
  { iso: 'JM', dial: '+1876', nameFr: 'Jamaïque', nameEn: 'Jamaica', flag: '🇯🇲', minDigits: 7, maxDigits: 7, example: '210 1234' },
  { iso: 'JP', dial: '+81', nameFr: 'Japon', nameEn: 'Japan', flag: '🇯🇵', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '90 1234 5678' },
  { iso: 'JO', dial: '+962', nameFr: 'Jordanie', nameEn: 'Jordan', flag: '🇯🇴', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '7 9012 3456' },
  { iso: 'KZ', dial: '+7', nameFr: 'Kazakhstan', nameEn: 'Kazakhstan', flag: '🇰🇿', minDigits: 10, maxDigits: 10, example: '771 000 9998' },
  { iso: 'KE', dial: '+254', nameFr: 'Kenya', nameEn: 'Kenya', flag: '🇰🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '712 123456' },
  { iso: 'KG', dial: '+996', nameFr: 'Kirghizistan', nameEn: 'Kyrgyzstan', flag: '🇰🇬', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '700 123 456' },
  { iso: 'KI', dial: '+686', nameFr: 'Kiribati', nameEn: 'Kiribati', flag: '🇰🇮', minDigits: 5, maxDigits: 8, example: '7200 1234' },
  { iso: 'XK', dial: '+383', nameFr: 'Kosovo', nameEn: 'Kosovo', flag: '🇽🇰', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '43 201 234' },
  { iso: 'KW', dial: '+965', nameFr: 'Koweït', nameEn: 'Kuwait', flag: '🇰🇼', minDigits: 8, maxDigits: 8, example: '500 12345' },
  { iso: 'LA', dial: '+856', nameFr: 'Laos', nameEn: 'Laos', flag: '🇱🇦', minDigits: 9, maxDigits: 10, stripLeadingZero: true, example: '20 23 456 789' },
  { iso: 'LS', dial: '+266', nameFr: 'Lesotho', nameEn: 'Lesotho', flag: '🇱🇸', minDigits: 8, maxDigits: 8, example: '5012 3456' },
  { iso: 'LV', dial: '+371', nameFr: 'Lettonie', nameEn: 'Latvia', flag: '🇱🇻', minDigits: 8, maxDigits: 8, example: '21 234 567' },
  { iso: 'LB', dial: '+961', nameFr: 'Liban', nameEn: 'Lebanon', flag: '🇱🇧', minDigits: 7, maxDigits: 8, stripLeadingZero: true, example: '71 123 456' },
  { iso: 'LR', dial: '+231', nameFr: 'Liberia', nameEn: 'Liberia', flag: '🇱🇷', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '77 012 3456' },
  { iso: 'LY', dial: '+218', nameFr: 'Libye', nameEn: 'Libya', flag: '🇱🇾', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '91 2345678' },
  { iso: 'LI', dial: '+423', nameFr: 'Liechtenstein', nameEn: 'Liechtenstein', flag: '🇱🇮', minDigits: 7, maxDigits: 9, example: '660 123 456' },
  { iso: 'LT', dial: '+370', nameFr: 'Lituanie', nameEn: 'Lithuania', flag: '🇱🇹', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '612 34567' },
  { iso: 'LU', dial: '+352', nameFr: 'Luxembourg', nameEn: 'Luxembourg', flag: '🇱🇺', minDigits: 6, maxDigits: 11, example: '628 123 456' },
  { iso: 'MK', dial: '+389', nameFr: 'Macédoine du Nord', nameEn: 'North Macedonia', flag: '🇲🇰', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '72 345 678' },
  { iso: 'MG', dial: '+261', nameFr: 'Madagascar', nameEn: 'Madagascar', flag: '🇲🇬', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '32 12 345 67' },
  { iso: 'MY', dial: '+60', nameFr: 'Malaisie', nameEn: 'Malaysia', flag: '🇲🇾', minDigits: 9, maxDigits: 10, stripLeadingZero: true, example: '12 345 6789' },
  { iso: 'MW', dial: '+265', nameFr: 'Malawi', nameEn: 'Malawi', flag: '🇲🇼', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '991 23 45 67' },
  { iso: 'MV', dial: '+960', nameFr: 'Maldives', nameEn: 'Maldives', flag: '🇲🇻', minDigits: 7, maxDigits: 7, example: '771 2345' },
  { iso: 'ML', dial: '+223', nameFr: 'Mali', nameEn: 'Mali', flag: '🇲🇱', minDigits: 8, maxDigits: 8, startsWith: ['6', '7', '8', '9', '2'], example: '70 12 34 56' },
  { iso: 'MT', dial: '+356', nameFr: 'Malte', nameEn: 'Malta', flag: '🇲🇹', minDigits: 8, maxDigits: 8, example: '9696 1234' },
  { iso: 'MA', dial: '+212', nameFr: 'Maroc', nameEn: 'Morocco', flag: '🇲🇦', minDigits: 9, maxDigits: 9, stripLeadingZero: true, startsWith: ['5', '6', '7'], example: '6 12 34 56 78' },
  { iso: 'MH', dial: '+692', nameFr: 'Îles Marshall', nameEn: 'Marshall Islands', flag: '🇲🇭', minDigits: 7, maxDigits: 7, example: '235 1234' },
  { iso: 'MU', dial: '+230', nameFr: 'Maurice', nameEn: 'Mauritius', flag: '🇲🇺', minDigits: 8, maxDigits: 8, example: '5251 2345' },
  { iso: 'MR', dial: '+222', nameFr: 'Mauritanie', nameEn: 'Mauritania', flag: '🇲🇷', minDigits: 8, maxDigits: 8, example: '22 12 34 56' },
  { iso: 'MX', dial: '+52', nameFr: 'Mexique', nameEn: 'Mexico', flag: '🇲🇽', minDigits: 10, maxDigits: 10, example: '55 1234 5678' },
  { iso: 'FM', dial: '+691', nameFr: 'Micronésie', nameEn: 'Micronesia', flag: '🇫🇲', minDigits: 7, maxDigits: 7, example: '350 1234' },
  { iso: 'MD', dial: '+373', nameFr: 'Moldavie', nameEn: 'Moldova', flag: '🇲🇩', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '621 12 345' },
  { iso: 'MC', dial: '+377', nameFr: 'Monaco', nameEn: 'Monaco', flag: '🇲🇨', minDigits: 8, maxDigits: 9, example: '6 12 34 56 78' },
  { iso: 'MN', dial: '+976', nameFr: 'Mongolie', nameEn: 'Mongolia', flag: '🇲🇳', minDigits: 8, maxDigits: 8, example: '8812 3456' },
  { iso: 'ME', dial: '+382', nameFr: 'Monténégro', nameEn: 'Montenegro', flag: '🇲🇪', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '67 622 901' },
  { iso: 'MZ', dial: '+258', nameFr: 'Mozambique', nameEn: 'Mozambique', flag: '🇲🇿', minDigits: 9, maxDigits: 9, example: '82 123 4567' },
  { iso: 'MM', dial: '+95', nameFr: 'Myanmar (Birmanie)', nameEn: 'Myanmar', flag: '🇲🇲', minDigits: 8, maxDigits: 10, stripLeadingZero: true, example: '9 212 3456' },
  { iso: 'NA', dial: '+264', nameFr: 'Namibie', nameEn: 'Namibia', flag: '🇳🇦', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '81 123 4567' },
  { iso: 'NR', dial: '+674', nameFr: 'Nauru', nameEn: 'Nauru', flag: '🇳🇷', minDigits: 7, maxDigits: 7, example: '555 1234' },
  { iso: 'NP', dial: '+977', nameFr: 'Népal', nameEn: 'Nepal', flag: '🇳🇵', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '984 1234567' },
  { iso: 'NI', dial: '+505', nameFr: 'Nicaragua', nameEn: 'Nicaragua', flag: '🇳🇮', minDigits: 8, maxDigits: 8, example: '8123 4567' },
  { iso: 'NE', dial: '+227', nameFr: 'Niger', nameEn: 'Niger', flag: '🇳🇪', minDigits: 8, maxDigits: 8, startsWith: ['8', '9', '7', '2'], example: '93 12 34 56' },
  { iso: 'NG', dial: '+234', nameFr: 'Nigeria', nameEn: 'Nigeria', flag: '🇳🇬', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '802 123 4567' },
  { iso: 'NO', dial: '+47', nameFr: 'Norvège', nameEn: 'Norway', flag: '🇳🇴', minDigits: 8, maxDigits: 8, example: '406 12 345' },
  { iso: 'NZ', dial: '+64', nameFr: 'Nouvelle-Zélande', nameEn: 'New Zealand', flag: '🇳🇿', minDigits: 8, maxDigits: 10, stripLeadingZero: true, example: '21 123 4567' },
  { iso: 'OM', dial: '+968', nameFr: 'Oman', nameEn: 'Oman', flag: '🇴🇲', minDigits: 8, maxDigits: 8, example: '9212 3456' },
  { iso: 'UG', dial: '+256', nameFr: 'Ouganda', nameEn: 'Uganda', flag: '🇺🇬', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '712 345678' },
  { iso: 'UZ', dial: '+998', nameFr: 'Ouzbékistan', nameEn: 'Uzbekistan', flag: '🇺🇿', minDigits: 9, maxDigits: 9, example: '91 234 56 78' },
  { iso: 'PK', dial: '+92', nameFr: 'Pakistan', nameEn: 'Pakistan', flag: '🇵🇰', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '301 2345678' },
  { iso: 'PW', dial: '+680', nameFr: 'Palaos', nameEn: 'Palau', flag: '🇵🇼', minDigits: 7, maxDigits: 7, example: '620 1234' },
  { iso: 'PS', dial: '+970', nameFr: 'Palestine', nameEn: 'Palestine', flag: '🇵🇸', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '59 912 3456' },
  { iso: 'PA', dial: '+507', nameFr: 'Panama', nameEn: 'Panama', flag: '🇵🇦', minDigits: 8, maxDigits: 8, example: '6123 4567' },
  { iso: 'PG', dial: '+675', nameFr: 'Papouasie-Nouvelle-Guinée', nameEn: 'Papua New Guinea', flag: '🇵🇬', minDigits: 8, maxDigits: 8, example: '7012 3456' },
  { iso: 'PY', dial: '+595', nameFr: 'Paraguay', nameEn: 'Paraguay', flag: '🇵🇾', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '961 456789' },
  { iso: 'NL', dial: '+31', nameFr: 'Pays-Bas', nameEn: 'Netherlands', flag: '🇳🇱', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '6 12345678' },
  { iso: 'PE', dial: '+51', nameFr: 'Pérou', nameEn: 'Peru', flag: '🇵🇪', minDigits: 9, maxDigits: 9, example: '912 345 678' },
  { iso: 'PH', dial: '+63', nameFr: 'Philippines', nameEn: 'Philippines', flag: '🇵🇭', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '917 123 4567' },
  { iso: 'PL', dial: '+48', nameFr: 'Pologne', nameEn: 'Poland', flag: '🇵🇱', minDigits: 9, maxDigits: 9, example: '512 345 678' },
  { iso: 'PT', dial: '+351', nameFr: 'Portugal', nameEn: 'Portugal', flag: '🇵🇹', minDigits: 9, maxDigits: 9, example: '912 345 678' },
  { iso: 'QA', dial: '+974', nameFr: 'Qatar', nameEn: 'Qatar', flag: '🇶🇦', minDigits: 8, maxDigits: 8, example: '3312 3456' },
  { iso: 'CF', dial: '+236', nameFr: 'République centrafricaine', nameEn: 'Central African Republic', flag: '🇨🇫', minDigits: 8, maxDigits: 8, startsWith: ['7', '2'], example: '70 12 34 56' },
  { iso: 'DO', dial: '+1809', nameFr: 'République dominicaine', nameEn: 'Dominican Republic', flag: '🇩🇴', minDigits: 7, maxDigits: 7, example: '234 5678' },
  { iso: 'CZ', dial: '+420', nameFr: 'République tchèque', nameEn: 'Czech Republic', flag: '🇨🇿', minDigits: 9, maxDigits: 9, example: '601 123 456' },
  { iso: 'RO', dial: '+40', nameFr: 'Roumanie', nameEn: 'Romania', flag: '🇷🇴', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '712 034 567' },
  { iso: 'GB', dial: '+44', nameFr: 'Royaume-Uni', nameEn: 'United Kingdom', flag: '🇬🇧', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '7400 123456' },
  { iso: 'RU', dial: '+7', nameFr: 'Russie', nameEn: 'Russia', flag: '🇷🇺', minDigits: 10, maxDigits: 10, example: '912 345 67 89' },
  { iso: 'RW', dial: '+250', nameFr: 'Rwanda', nameEn: 'Rwanda', flag: '🇷🇼', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '720 123 456' },
  { iso: 'KN', dial: '+1869', nameFr: 'Saint-Christophe-et-Niévès', nameEn: 'Saint Kitts and Nevis', flag: '🇰🇳', minDigits: 7, maxDigits: 7, example: '765 1234' },
  { iso: 'SM', dial: '+378', nameFr: 'Saint-Marin', nameEn: 'San Marino', flag: '🇸🇲', minDigits: 8, maxDigits: 10, example: '66 66 12 12' },
  { iso: 'VC', dial: '+1784', nameFr: 'Saint-Vincent-et-les-Grenadines', nameEn: 'Saint Vincent and the Grenadines', flag: '🇻🇨', minDigits: 7, maxDigits: 7, example: '430 1234' },
  { iso: 'LC', dial: '+1758', nameFr: 'Sainte-Lucie', nameEn: 'Saint Lucia', flag: '🇱🇨', minDigits: 7, maxDigits: 7, example: '284 1234' },
  { iso: 'SB', dial: '+677', nameFr: 'Îles Salomon', nameEn: 'Solomon Islands', flag: '🇸🇧', minDigits: 5, maxDigits: 7, example: '742 1234' },
  { iso: 'SV', dial: '+503', nameFr: 'Salvador', nameEn: 'El Salvador', flag: '🇸🇻', minDigits: 8, maxDigits: 8, example: '7012 3456' },
  { iso: 'WS', dial: '+685', nameFr: 'Samoa', nameEn: 'Samoa', flag: '🇼🇸', minDigits: 5, maxDigits: 7, example: '721 2345' },
  { iso: 'ST', dial: '+239', nameFr: 'Sao Tomé-et-Principe', nameEn: 'São Tomé and Príncipe', flag: '🇸🇹', minDigits: 7, maxDigits: 7, example: '981 1234' },
  { iso: 'SN', dial: '+221', nameFr: 'Sénégal', nameEn: 'Senegal', flag: '🇸🇳', minDigits: 9, maxDigits: 9, startsWith: ['7', '3'], example: '77 123 45 67' },
  { iso: 'RS', dial: '+381', nameFr: 'Serbie', nameEn: 'Serbia', flag: '🇷🇸', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '60 1234567' },
  { iso: 'SC', dial: '+248', nameFr: 'Seychelles', nameEn: 'Seychelles', flag: '🇸🇨', minDigits: 7, maxDigits: 7, example: '2 510 123' },
  { iso: 'SL', dial: '+232', nameFr: 'Sierra Leone', nameEn: 'Sierra Leone', flag: '🇸🇱', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '25 123456' },
  { iso: 'SG', dial: '+65', nameFr: 'Singapour', nameEn: 'Singapore', flag: '🇸🇬', minDigits: 8, maxDigits: 8, example: '8123 4567' },
  { iso: 'SK', dial: '+421', nameFr: 'Slovaquie', nameEn: 'Slovakia', flag: '🇸🇰', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '912 123 456' },
  { iso: 'SI', dial: '+386', nameFr: 'Slovénie', nameEn: 'Slovenia', flag: '🇸🇮', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '31 234 567' },
  { iso: 'SO', dial: '+252', nameFr: 'Somalie', nameEn: 'Somalia', flag: '🇸🇴', minDigits: 8, maxDigits: 9, stripLeadingZero: true, example: '61 1234567' },
  { iso: 'SD', dial: '+249', nameFr: 'Soudan', nameEn: 'Sudan', flag: '🇸🇩', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '91 123 1234' },
  { iso: 'SS', dial: '+211', nameFr: 'Soudan du Sud', nameEn: 'South Sudan', flag: '🇸🇸', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '977 123 456' },
  { iso: 'LK', dial: '+94', nameFr: 'Sri Lanka', nameEn: 'Sri Lanka', flag: '🇱🇰', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '71 234 5678' },
  { iso: 'SE', dial: '+46', nameFr: 'Suède', nameEn: 'Sweden', flag: '🇸🇪', minDigits: 7, maxDigits: 10, stripLeadingZero: true, example: '70 123 45 67' },
  { iso: 'CH', dial: '+41', nameFr: 'Suisse', nameEn: 'Switzerland', flag: '🇨🇭', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '78 123 45 67' },
  { iso: 'SR', dial: '+597', nameFr: 'Suriname', nameEn: 'Suriname', flag: '🇸🇷', minDigits: 7, maxDigits: 7, example: '741 2345' },
  { iso: 'SY', dial: '+963', nameFr: 'Syrie', nameEn: 'Syria', flag: '🇸🇾', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '944 567 890' },
  { iso: 'TJ', dial: '+992', nameFr: 'Tadjikistan', nameEn: 'Tajikistan', flag: '🇹🇯', minDigits: 9, maxDigits: 9, example: '917 12 3456' },
  { iso: 'TW', dial: '+886', nameFr: 'Taïwan', nameEn: 'Taiwan', flag: '🇹🇼', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '912 345 678' },
  { iso: 'TZ', dial: '+255', nameFr: 'Tanzanie', nameEn: 'Tanzania', flag: '🇹🇿', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '621 234 567' },
  { iso: 'TD', dial: '+235', nameFr: 'Tchad', nameEn: 'Chad', flag: '🇹🇩', minDigits: 8, maxDigits: 8, startsWith: ['6', '9', '7', '2'], example: '63 01 23 45' },
  { iso: 'TH', dial: '+66', nameFr: 'Thaïlande', nameEn: 'Thailand', flag: '🇹🇭', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '81 234 5678' },
  { iso: 'TL', dial: '+670', nameFr: 'Timor oriental', nameEn: 'Timor-Leste', flag: '🇹🇱', minDigits: 7, maxDigits: 8, example: '7721 2345' },
  { iso: 'TG', dial: '+228', nameFr: 'Togo', nameEn: 'Togo', flag: '🇹🇬', minDigits: 8, maxDigits: 8, startsWith: ['9', '7', '2'], example: '90 12 34 56' },
  { iso: 'TO', dial: '+676', nameFr: 'Tonga', nameEn: 'Tonga', flag: '🇹🇴', minDigits: 5, maxDigits: 7, example: '771 5123' },
  { iso: 'TT', dial: '+1868', nameFr: 'Trinité-et-Tobago', nameEn: 'Trinidad and Tobago', flag: '🇹🇹', minDigits: 7, maxDigits: 7, example: '291 1234' },
  { iso: 'TN', dial: '+216', nameFr: 'Tunisie', nameEn: 'Tunisia', flag: '🇹🇳', minDigits: 8, maxDigits: 8, example: '20 123 456' },
  { iso: 'TM', dial: '+993', nameFr: 'Turkménistan', nameEn: 'Turkmenistan', flag: '🇹🇲', minDigits: 8, maxDigits: 8, example: '66 123456' },
  { iso: 'TR', dial: '+90', nameFr: 'Turquie', nameEn: 'Turkey', flag: '🇹🇷', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '501 234 56 78' },
  { iso: 'TV', dial: '+688', nameFr: 'Tuvalu', nameEn: 'Tuvalu', flag: '🇹🇻', minDigits: 5, maxDigits: 7, example: '901 234' },
  { iso: 'UA', dial: '+380', nameFr: 'Ukraine', nameEn: 'Ukraine', flag: '🇺🇦', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '50 123 4567' },
  { iso: 'UY', dial: '+598', nameFr: 'Uruguay', nameEn: 'Uruguay', flag: '🇺🇾', minDigits: 8, maxDigits: 8, stripLeadingZero: true, example: '94 231 234' },
  { iso: 'VU', dial: '+678', nameFr: 'Vanuatu', nameEn: 'Vanuatu', flag: '🇻🇺', minDigits: 5, maxDigits: 7, example: '591 2345' },
  { iso: 'VA', dial: '+379', nameFr: 'Vatican', nameEn: 'Vatican City', flag: '🇻🇦', minDigits: 6, maxDigits: 10, example: '06 698 12345' },
  { iso: 'VE', dial: '+58', nameFr: 'Venezuela', nameEn: 'Venezuela', flag: '🇻🇪', minDigits: 10, maxDigits: 10, stripLeadingZero: true, example: '412 1234567' },
  { iso: 'VN', dial: '+84', nameFr: 'Viêt Nam', nameEn: 'Vietnam', flag: '🇻🇳', minDigits: 9, maxDigits: 10, stripLeadingZero: true, example: '91 234 56 78' },
  { iso: 'YE', dial: '+967', nameFr: 'Yémen', nameEn: 'Yemen', flag: '🇾🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '712 345 678' },
  { iso: 'ZM', dial: '+260', nameFr: 'Zambie', nameEn: 'Zambia', flag: '🇿🇲', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '95 5123456' },
  { iso: 'ZW', dial: '+263', nameFr: 'Zimbabwe', nameEn: 'Zimbabwe', flag: '🇿🇼', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '71 234 5678' },
  { iso: 'GP', dial: '+590', nameFr: 'Guadeloupe', nameEn: 'Guadeloupe', flag: '🇬🇵', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '690 12 34 56' },
  { iso: 'MQ', dial: '+596', nameFr: 'Martinique', nameEn: 'Martinique', flag: '🇲🇶', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '696 12 34 56' },
  { iso: 'GF', dial: '+594', nameFr: 'Guyane française', nameEn: 'French Guiana', flag: '🇬🇫', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '694 12 34 56' },
  { iso: 'RE', dial: '+262', nameFr: 'La Réunion', nameEn: 'Réunion', flag: '🇷🇪', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '692 12 34 56' },
  { iso: 'YT', dial: '+262', nameFr: 'Mayotte', nameEn: 'Mayotte', flag: '🇾🇹', minDigits: 9, maxDigits: 9, stripLeadingZero: true, example: '639 12 34 56' },
  { iso: 'NC', dial: '+687', nameFr: 'Nouvelle-Calédonie', nameEn: 'New Caledonia', flag: '🇳🇨', minDigits: 6, maxDigits: 6, example: '75 12 34' },
  { iso: 'PF', dial: '+689', nameFr: 'Polynésie française', nameEn: 'French Polynesia', flag: '🇵🇫', minDigits: 8, maxDigits: 8, example: '87 12 34 56' },
  { iso: 'MO', dial: '+853', nameFr: 'Macao', nameEn: 'Macao', flag: '🇲🇴', minDigits: 8, maxDigits: 8, example: '6612 3456' },
  { iso: 'PR', dial: '+1787', nameFr: 'Porto Rico', nameEn: 'Puerto Rico', flag: '🇵🇷', minDigits: 7, maxDigits: 7, example: '234 5678' },
];

export const ALL_COUNTRIES: CountryDialOption[] = RAW_COUNTRIES;

export function getCountryByIso(iso: string): CountryDialOption {
  const upper = iso.toUpperCase();
  return ALL_COUNTRIES.find((c) => c.iso === upper) || ALL_COUNTRIES[0];
}

export function getSortedCountries(language: Language): CountryDialOption[] {
  const priorityIsos = ['CM', 'CI', 'SN', 'GA', 'CG', 'CD', 'BJ', 'TG', 'BF', 'ML', 'NE', 'GN', 'TD', 'CF', 'FR', 'BE', 'CH', 'CA', 'US', 'GB'];
  const priorityMap = new Map(priorityIsos.map((iso, i) => [iso, i]));

  return [...ALL_COUNTRIES].sort((a, b) => {
    const pa = priorityMap.get(a.iso);
    const pb = priorityMap.get(b.iso);
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    const nameA = language === 'fr' ? a.nameFr : a.nameEn;
    const nameB = language === 'fr' ? b.nameFr : b.nameEn;
    return nameA.localeCompare(nameB, language);
  });
}

function isFakeOrDummyDigits(digits: string): boolean {
  if (!digits) return true;
  // All identical digits: 000000000, 666666666, etc.
  if (/^(\d)\1+$/.test(digits)) return true;

  // Mostly one repeated digit (e.g. 600000000, 699999999, 000000001)
  const counts: Record<string, number> = {};
  for (const ch of digits) {
    counts[ch] = (counts[ch] || 0) + 1;
  }
  const maxFreq = Math.max(...Object.values(counts));
  if (digits.length >= 7 && maxFreq >= digits.length - 1) return true;

  // Sequential ascending or descending numbers (12345678, 98765432, 01234567)
  const asc = '01234567890123456789';
  const desc = '98765432109876543210';
  if (digits.length >= 6 && (asc.includes(digits.slice(0, 6)) || desc.includes(digits.slice(0, 6)))) {
    return true;
  }
  if (digits.length >= 7 && (asc.includes(digits.slice(-6)) || desc.includes(digits.slice(-6)))) {
    return true;
  }

  return false;
}

export function validatePhoneForCountry(
  rawPhone: string,
  country: CountryDialOption,
  language: Language
): {
  valid: boolean;
  normalizedLocal: string;
  e164: string;
  error?: string;
} {
  const isFr = language === 'fr';
  const countryName = isFr ? country.nameFr : country.nameEn;
  const trimmed = rawPhone.trim();

  if (!trimmed) {
    return {
      valid: false,
      normalizedLocal: '',
      e164: '',
      error: isFr
        ? 'Veuillez saisir votre numéro de téléphone.'
        : 'Please enter your phone number.',
    };
  }

  // Reject letters or unexpected symbols
  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      normalizedLocal: '',
      e164: '',
      error: isFr
        ? 'Le numéro de téléphone ne doit contenir que des chiffres.'
        : 'The phone number must contain digits only.',
    };
  }

  const compact = trimmed.replace(/[\s\-().]/g, '');
  const normalizedPlus = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  const dialDigits = country.dial.slice(1);

  // If the user explicitly typed an international prefix (+ or 00), it MUST match the selected country's dial code
  if (normalizedPlus.startsWith('+')) {
    if (!normalizedPlus.startsWith(country.dial)) {
      return {
        valid: false,
        normalizedLocal: '',
        e164: '',
        error: isFr
          ? `L'indicatif saisi ne correspond pas au pays sélectionné (${countryName} : ${country.dial}).`
          : `The entered country code does not match the selected country (${countryName}: ${country.dial}).`,
      };
    }
  }

  let localDigits = normalizedPlus.startsWith(country.dial)
    ? normalizedPlus.slice(country.dial.length).replace(/[^\d]/g, '')
    : normalizedPlus.replace(/[^\d]/g, '');

  // If user pasted full digits without '+' starting with the selected country dial code (e.g. 237677201028)
  if (
    !normalizedPlus.startsWith('+') &&
    localDigits.startsWith(dialDigits) &&
    localDigits.length >= dialDigits.length + country.minDigits
  ) {
    localDigits = localDigits.slice(dialDigits.length);
  }

  // Strip national leading trunk '0' where applicable (e.g. France 0612345678 -> 612345678)
  if (
    country.stripLeadingZero &&
    localDigits.startsWith('0') &&
    localDigits.length === country.maxDigits + 1
  ) {
    localDigits = localDigits.slice(1);
  }

  if (localDigits.length < country.minDigits || localDigits.length > country.maxDigits) {
    const expectedLen =
      country.minDigits === country.maxDigits
        ? `${country.minDigits}`
        : `${country.minDigits}-${country.maxDigits}`;
    return {
      valid: false,
      normalizedLocal: localDigits,
      e164: `${country.dial}${localDigits}`,
      error: isFr
        ? `Pour ${countryName} (${country.dial}), le numéro doit comporter ${expectedLen} chiffres (ex : ${country.example}).`
        : `For ${countryName} (${country.dial}), the phone number must have ${expectedLen} digits (e.g. ${country.example}).`,
    };
  }

  if (
    country.startsWith &&
    country.startsWith.length > 0 &&
    !country.startsWith.some((prefix) => localDigits.startsWith(prefix))
  ) {
    return {
      valid: false,
      normalizedLocal: localDigits,
      e164: `${country.dial}${localDigits}`,
      error: isFr
        ? `Ce numéro ne correspond pas au format téléphonique valide pour ${countryName} (ex : ${country.example}).`
        : `This number does not match a valid phone format for ${countryName} (e.g. ${country.example}).`,
    };
  }

  if (isFakeOrDummyDigits(localDigits)) {
    return {
      valid: false,
      normalizedLocal: localDigits,
      e164: `${country.dial}${localDigits}`,
      error: isFr
        ? `Veuillez saisir un vrai numéro de téléphone valide pour ${countryName} (pas de suite fictive).`
        : `Please enter a real, valid phone number for ${countryName} (no dummy sequences).`,
    };
  }

  return {
    valid: true,
    normalizedLocal: localDigits,
    e164: `${country.dial}${localDigits}`,
  };
}
