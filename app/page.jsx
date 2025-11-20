// app/page.jsx
"use client";
import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import LoginForm from "./components/LoginForm";
import RegisterForm from "./components/RegisterForm";
import { gamesAPI, packagesAPI, ordersAPI } from "@/lib/api";
import { defaultGames, defaultPackages } from "./data/defaultData";

export default function HomePage() {
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showPlayerDetailsModal, setShowPlayerDetailsModal] = useState(false);
  const [showPackagesModal, setShowPackagesModal] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);

  const [selectedGame, setSelectedGame] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [packageQuantity, setPackageQuantity] = useState(1);
  const [packageQuantities, setPackageQuantities] = useState({});
  const [playerDetails, setPlayerDetails] = useState({
    playerId: "",
    playerNickname: "",
  });
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentSlip, setPaymentSlip] = useState("");

  const [bannerImage, setBannerImage] = useState("");
  const [games, setGames] = useState([]);
  const [packages, setPackages] = useState([]);
  const [bankDetails, setBankDetails] = useState([]);

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userName, setUserName] = useState("");
  const [userRole, setUserRole] = useState("");
  const [userEmail, setUserEmail] = useState("");

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    setLoading(true);

    // Check login status
    const loggedIn = localStorage.getItem("isLoggedIn") === "true";
    setIsLoggedIn(loggedIn);
    setUserName(localStorage.getItem("userName") || "");
    setUserRole(localStorage.getItem("userRole") || "");
    setUserEmail(localStorage.getItem("userEmail") || "");

    // Load banner
    try {
      const axios = (await import("axios")).default;
      const res = await axios.get("/api/banners?type=header");
      const active = res.data.data?.find((b) => b.status === "active");
      setBannerImage(active?.image || "");
    } catch (err) {
      setBannerImage("");
    }

    // Load games & packages
    try {
      const [gamesRes, packagesRes] = await Promise.all([
        gamesAPI.getAll(),
        packagesAPI.getAll(),
      ]);
      setGames(
        gamesRes.data?.filter((g) => g.status === "active") || defaultGames
      );
      setPackages(
        packagesRes.data?.filter((p) => p.status === "active") ||
          defaultPackages
      );
    } catch (err) {
      setGames(defaultGames);
      setPackages(defaultPackages);
    }

    // Load bank details
    const savedBanks = localStorage.getItem('bankDetails');
    if (savedBanks) {
      setBankDetails(JSON.parse(savedBanks).filter(b => b.status === 'active'));
    } else {
      const defaultBanks = [
        { 
          id: 1, 
          bankName: 'eZcash', 
          accountName: 'SL Gaming Hub', 
          accountNumber: '0773043667', 
          type: 'mobile',
          status: 'active' 
        },
        { 
          id: 2, 
          bankName: 'Bank of Ceylon', 
          accountName: 'SL Gaming Hub (PVT) Ltd', 
          accountNumber: '0012345678901', 
          branch: 'Colombo Main', 
          swiftCode: 'BCEYLKLX',
          type: 'bank',
          status: 'active' 
        }
      ];
      setBankDetails(defaultBanks);
    }

    setLoading(false);
  };

  const handleTopUpClick = (game) => {
    const gamePackages = packages
      .filter((pkg) => (pkg.gameName || pkg.game) === game.name)
      .map((pkg) => ({
        id: pkg._id || pkg.id,
        amount: pkg.amount,
        price: pkg.price,
        image: pkg.image,
        popular: pkg.popular || false,
      }));

    setSelectedGame({
      ...game,
      packages: gamePackages.length > 0 ? gamePackages : [],
    });
    setPackageQuantity(1);
    // Initialize quantities for each package
    const initialQuantities = {};
    gamePackages.forEach(pkg => {
      initialQuantities[pkg.id] = 1;
    });
    setPackageQuantities(initialQuantities);
    setShowPackagesModal(true);
  };

  const handlePackageSelect = (pkg) => {
    if (!isLoggedIn) {
      setShowPackagesModal(false);
      setShowLoginModal(true);
      alert("Please login to purchase");
      return;
    }
    const quantity = packageQuantities[pkg.id] || 1;
    setSelectedPackage({ ...pkg, quantity: quantity });
    setShowPackagesModal(false);
    setShowPlayerDetailsModal(true);
  };

  const updatePackageQuantity = (pkgId, change) => {
    setPackageQuantities(prev => ({
      ...prev,
      [pkgId]: Math.max(1, (prev[pkgId] || 1) + change)
    }));
  };

  const setPackageQuantityDirect = (pkgId, value) => {
    setPackageQuantities(prev => ({
      ...prev,
      [pkgId]: Math.max(1, parseInt(value) || 1)
    }));
  };

  const handlePlayerDetailsSubmit = (e) => {
    e.preventDefault();
    if (
      !playerDetails.playerId.trim() ||
      !playerDetails.playerNickname.trim()
    ) {
      alert("Please enter both Player ID and Nickname");
      return;
    }
    setShowPlayerDetailsModal(false);
    setShowCheckoutModal(true);
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    if (!paymentMethod) return alert("Select payment method");
    if (!paymentSlip) return alert("Upload payment slip");

    const totalAmount =
      parseInt(selectedPackage.price.replace(/\D/g, "")) *
      selectedPackage.quantity;

    // Map payment method to match Order model enum
    const paymentMethodMap = {
      'bank_transfer': 'bank',
      'mobile_payment': 'ezcash'
    };

    const order = {
      orderNumber: `ORD${Date.now().toString().slice(-6)}`,
      customerName: userName,
      customerEmail: userEmail,
      game: selectedGame.name,
      package: selectedPackage.amount,
      quantity: selectedPackage.quantity,
      amount: totalAmount.toString(), // Convert to string for schema
      status: "pending",
      gameId: playerDetails.playerId,
      playerNickname: playerDetails.playerNickname,
      paymentMethod: paymentMethodMap[paymentMethod] || 'bank', // Map to enum value
      paymentSlip: paymentSlip,
    };

    try {
      const result = await ordersAPI.create(order);
      if (!result.success) throw new Error(result.error || "Order failed");

      // Send emails via API
      await Promise.all([
        fetch("/api/send-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: "slgaminghub09@gmail.com",
            subject: `New Order #${
              result.data.orderNumber || order.orderNumber
            }`,
            html: `<h2>New Order!</h2><pre>${JSON.stringify(
              order,
              null,
              2
            )}</pre>`,
          }),
        }),
        userEmail &&
          fetch("/api/send-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              to: userEmail,
              subject: `Order Confirmed #${
                result.data.orderNumber || order.orderNumber
              }`,
              html: `<h2>Thank you ${userName}!</h2><p>Your top-up is being processed.</p>`,
            }),
          }),
      ]).catch(() => console.log("Email failed but order saved"));

      alert(
        `Order placed successfully!\nOrder #: ${
          result.data.orderNumber || order.orderNumber
        }\nWe will deliver soon!`
      );
      
      // Reset after success
      setShowCheckoutModal(false);
      setPaymentMethod("");
      setPaymentSlip("");
      setSelectedPackage(null);
      setSelectedGame(null);
      setPlayerDetails({ playerId: "", playerNickname: "" });
    } catch (err) {
      console.error('Order submission error:', err);
      alert(`Order failed: ${err.message || 'Please try again.'}`);
      return;
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    setIsLoggedIn(false);
    setUserName("");
    setUserRole("");
    setUserEmail("");
    alert("Logged out!");
  };

  return (
    <div className="bg-blue-950 min-h-screen text-white">
      {/* Header */}
      <header className="bg-gray-900 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-orange-500 rounded-full flex items-center justify-center text-2xl font-bold">
              SL
            </div>
            <span className="text-2xl font-bold">SL Gaming Hub</span>
          </div>

          <div className="flex items-center gap-4">
            {isLoggedIn ? (
              <>
                {userRole === "admin" && (
                  <Link
                    href="/admin/orders"
                    className="px-5 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg font-bold"
                  >
                    Admin Panel
                  </Link>
                )}
                <span className="text-orange-400 font-medium">
                  Hi, {userName}
                </span>
                <button
                  onClick={handleLogout}
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 rounded-lg font-bold"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setShowLoginModal(true)}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg font-bold"
                >
                  Login
                </button>
                <button
                  onClick={() => setShowRegisterModal(true)}
                  className="px-5 py-2 bg-orange-600 hover:bg-orange-700 rounded-lg font-bold"
                >
                  Register
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Banner */}
      <div className="w-full h-64 md:h-96 relative overflow-hidden">
        {bannerImage ? (
          <img
            src={bannerImage}
            alt="Banner"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-r from-purple-900 to-blue-900 flex items-center justify-center">
            <h1 className="text-5xl md:text-7xl font-bold text-center">
              SL Gaming Hub
            </h1>
          </div>
        )}
      </div>

      {/* Games Grid */}
      <div className="max-w-7xl mx-auto p-6">
        <h2 className="text-5xl font-bold text-center mb-12 bg-gradient-to-r from-yellow-400 to-orange-500 bg-clip-text text-transparent">
          Featured Games
        </h2>

        {loading ? (
          <div className="text-center py-20">
            <div className="inline-block animate-spin rounded-full h-16 w-16 border-4 border-yellow-500 border-t-transparent"></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {games.map((game) => {
              const hasPackages = packages.some(
                (pkg) => (pkg.gameName || pkg.game) === game.name
              );
              return (
                <div
                  key={game._id || game.id}
                  className="bg-gray-800 rounded-2xl p-8 text-center hover:shadow-2xl hover:shadow-yellow-500/30 transition-all cursor-pointer border border-gray-700 hover:border-yellow-500"
                  onClick={() => hasPackages && handleTopUpClick(game)}
                >
                  <img
                    src={game.image}
                    alt={game.name}
                    className="w-48 h-48 mx-auto object-contain rounded-xl mb-6"
                  />
                  <h3 className="text-3xl font-bold mb-4 text-yellow-400">
                    {game.name}
                  </h3>
                  <p className="text-gray-400 mb-6">{game.description}</p>
                  <button
                    className={`w-full py-4 rounded-xl font-bold text-lg transition ${
                      hasPackages
                        ? "bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 text-black"
                        : "bg-gray-700 text-gray-500 cursor-not-allowed"
                    }`}
                    disabled={!hasPackages}
                  >
                    {hasPackages ? "Top Up Now →" : "No Packages"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      {showLoginModal && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="relative">
            <button
              onClick={() => setShowLoginModal(false)}
              className="absolute -top-12 right-0 text-white text-3xl"
            >
              ✕
            </button>
            <LoginForm
              onClose={() => setShowLoginModal(false)}
              onShowRegister={() => {
                setShowLoginModal(false);
                setShowRegisterModal(true);
              }}
            />
          </div>
        </div>
      )}

      {showRegisterModal && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="relative">
            <button
              onClick={() => setShowRegisterModal(false)}
              className="absolute -top-12 right-0 text-white text-3xl"
            >
              ✕
            </button>
            <RegisterForm
              onClose={() => setShowRegisterModal(false)}
              onShowLogin={() => {
                setShowRegisterModal(false);
                setShowLoginModal(true);
              }}
            />
          </div>
        </div>
      )}

      {/* Packages Modal */}
      {showPackagesModal && selectedGame && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-2xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-3xl font-bold text-yellow-400">
                {selectedGame.name} - Select Package
              </h2>
              <button
                onClick={() => setShowPackagesModal(false)}
                className="text-white text-3xl hover:text-red-500"
              >
                ✕
              </button>
            </div>

            {selectedGame.packages && selectedGame.packages.length > 0 ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {selectedGame.packages.map((pkg) => {
                    const quantity = packageQuantities[pkg.id] || 1;
                    const price = parseInt(pkg.price.replace(/\D/g, ""));
                    const totalPrice = price * quantity;
                    
                    return (
                      <div
                        key={pkg.id}
                        className={`bg-gray-700 rounded-xl p-6 border-2 transition hover:shadow-lg hover:shadow-yellow-500/30 ${
                          pkg.popular ? "border-yellow-500" : "border-gray-600"
                        }`}
                      >
                        {pkg.popular && (
                          <span className="inline-block bg-yellow-500 text-black px-3 py-1 rounded-full text-sm font-bold mb-3">
                            Popular
                          </span>
                        )}
                        {pkg.image && (
                          <img
                            src={pkg.image}
                            alt={pkg.amount}
                            className="w-full h-32 object-contain mb-4"
                          />
                        )}
                        <h3 className="text-xl font-bold text-white mb-2">
                          {pkg.amount}
                        </h3>
                        <p className="text-2xl font-bold text-yellow-400 mb-3">
                          {pkg.price}
                        </p>
                        
                        {/* Quantity Controls */}
                        <div className="mb-4">
                          <label className="block text-gray-300 text-sm mb-2">Quantity:</label>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updatePackageQuantity(pkg.id, -1);
                              }}
                              className="bg-gray-600 hover:bg-gray-500 text-white font-bold py-2 px-4 rounded-lg transition"
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={quantity}
                              onChange={(e) => {
                                e.stopPropagation();
                                setPackageQuantityDirect(pkg.id, e.target.value);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="w-20 p-2 text-center rounded-lg bg-gray-600 text-white border border-gray-500 focus:border-yellow-500 focus:outline-none"
                            />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updatePackageQuantity(pkg.id, 1);
                              }}
                              className="bg-gray-600 hover:bg-gray-500 text-white font-bold py-2 px-4 rounded-lg transition"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        
                        <p className="text-gray-300 mb-4">
                          <strong>Total:</strong> <span className="text-yellow-400 font-bold">Rs. {totalPrice}</span>
                        </p>
                        
                        <button
                          onClick={() => handlePackageSelect(pkg)}
                          className="w-full py-3 bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 rounded-lg font-bold text-black transition"
                        >
                          Select Package
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-center text-gray-400 py-10">
                No packages available for this game.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Player Details Modal */}
      {showPlayerDetailsModal && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-2xl p-8 max-w-md w-full">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-3xl font-bold text-yellow-400">
                Enter Player Details
              </h2>
              <button
                onClick={() => setShowPlayerDetailsModal(false)}
                className="text-white text-3xl hover:text-red-500"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePlayerDetailsSubmit}>
              <div className="mb-4">
                <label className="block text-gray-300 mb-2">Player ID:</label>
                <input
                  type="text"
                  value={playerDetails.playerId}
                  onChange={(e) =>
                    setPlayerDetails({ ...playerDetails, playerId: e.target.value })
                  }
                  className="w-full p-3 rounded-lg bg-gray-700 text-white border border-gray-600"
                  placeholder="Enter your game ID"
                  required
                />
              </div>

              <div className="mb-6">
                <label className="block text-gray-300 mb-2">Player Nickname:</label>
                <input
                  type="text"
                  value={playerDetails.playerNickname}
                  onChange={(e) =>
                    setPlayerDetails({
                      ...playerDetails,
                      playerNickname: e.target.value,
                    })
                  }
                  className="w-full p-3 rounded-lg bg-gray-700 text-white border border-gray-600"
                  placeholder="Enter your in-game nickname"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 rounded-xl font-bold text-lg text-black transition"
              >
                Continue to Checkout
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {showCheckoutModal && selectedPackage && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-2xl p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-3xl font-bold text-yellow-400">Checkout</h2>
              <button
                onClick={() => setShowCheckoutModal(false)}
                className="text-white text-3xl hover:text-red-500"
              >
                ✕
              </button>
            </div>

            <div className="bg-gray-700 rounded-xl p-6 mb-6">
              <h3 className="text-xl font-bold mb-4">Order Summary</h3>
              <div className="space-y-2 text-gray-300">
                <p><strong>Game:</strong> {selectedGame.name}</p>
                <p><strong>Package:</strong> {selectedPackage.amount}</p>
                <p><strong>Quantity:</strong> {selectedPackage.quantity}</p>
                <p><strong>Player ID:</strong> {playerDetails.playerId}</p>
                <p><strong>Nickname:</strong> {playerDetails.playerNickname}</p>
                <p className="text-2xl font-bold text-yellow-400 mt-4">
                  Total: Rs. {parseInt(selectedPackage.price.replace(/\D/g, "")) * selectedPackage.quantity}
                </p>
              </div>
            </div>

            <form onSubmit={handleCheckoutSubmit}>
              <div className="mb-4">
                <label className="block text-gray-300 mb-2">Payment Method:</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full p-3 rounded-lg bg-gray-700 text-white border border-gray-600"
                  required
                >
                  <option value="">Select Payment Method</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="mobile_payment">Mobile Payment</option>
                </select>
              </div>

              {/* Display Payment Details based on selected method */}
              {paymentMethod === 'mobile_payment' && (
                <div className="mb-6 bg-gradient-to-br from-green-900 to-green-800 rounded-xl p-6 border-2 border-green-500">
                  <h3 className="text-xl font-bold mb-4 text-green-300">📱 Mobile Payment Details</h3>
                  {bankDetails.filter(b => b.type === 'mobile').length > 0 ? (
                    <div className="space-y-4">
                      {bankDetails.filter(b => b.type === 'mobile').map((bank) => (
                        <div key={bank.id} className="bg-black bg-opacity-30 rounded-lg p-4">
                          <p className="text-sm text-green-300 font-semibold mb-1">{bank.bankName}</p>
                          <p className="text-xs text-gray-400 mb-2">{bank.accountName}</p>
                          <div className="bg-gray-900 rounded-lg p-3">
                            <p className="text-xs text-gray-400 mb-1">Mobile Number</p>
                            <p className="text-2xl font-mono font-bold text-white">{bank.accountNumber}</p>
                          </div>
                        </div>
                      ))}
                      <p className="text-sm text-green-200 mt-3">💡 Send payment to any of the above numbers and upload the payment slip below.</p>
                    </div>
                  ) : (
                    <p className="text-gray-400">No mobile payment details available.</p>
                  )}
                </div>
              )}

              {paymentMethod === 'bank_transfer' && (
                <div className="mb-6 bg-gradient-to-br from-blue-900 to-blue-800 rounded-xl p-6 border-2 border-blue-500">
                  <h3 className="text-xl font-bold mb-4 text-blue-300">🏦 Bank Transfer Details</h3>
                  {bankDetails.filter(b => b.type === 'bank').length > 0 ? (
                    <div className="space-y-4">
                      {bankDetails.filter(b => b.type === 'bank').map((bank) => (
                        <div key={bank.id} className="bg-black bg-opacity-30 rounded-lg p-4">
                          <p className="text-lg text-blue-300 font-bold mb-1">{bank.bankName}</p>
                          <p className="text-sm text-gray-400 mb-3">{bank.accountName}</p>
                          
                          <div className="space-y-2">
                            <div className="bg-gray-900 rounded-lg p-3">
                              <p className="text-xs text-gray-400 mb-1">Account Number</p>
                              <p className="text-xl font-mono font-bold text-white">{bank.accountNumber}</p>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-2">
                              {bank.branch && (
                                <div className="bg-gray-900 rounded-lg p-3">
                                  <p className="text-xs text-gray-400 mb-1">Branch</p>
                                  <p className="text-sm font-semibold text-white">{bank.branch}</p>
                                </div>
                              )}
                              {bank.swiftCode && (
                                <div className="bg-gray-900 rounded-lg p-3">
                                  <p className="text-xs text-gray-400 mb-1">SWIFT Code</p>
                                  <p className="text-sm font-semibold text-white">{bank.swiftCode}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                      <p className="text-sm text-blue-200 mt-3">💡 Transfer to the account above and upload the payment slip below.</p>
                    </div>
                  ) : (
                    <p className="text-gray-400">No bank account details available.</p>
                  )}
                </div>
              )}

              <div className="mb-6">
                <label className="block text-gray-300 mb-2">Upload Payment Slip:</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        setPaymentSlip(reader.result);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="w-full p-3 rounded-lg bg-gray-700 text-white border border-gray-600"
                  required
                />
                {paymentSlip && (
                  <img
                    src={paymentSlip}
                    alt="Payment slip preview"
                    className="mt-4 max-h-48 rounded-lg"
                  />
                )}
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-gradient-to-r from-green-500 to-blue-500 hover:from-green-600 hover:to-blue-600 rounded-xl font-bold text-lg text-white transition"
              >
                Place Order
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-gray-900 py-8 mt-20 text-center">
        <p>&copy; 2025 SL Gaming Hub. All rights reserved.</p>
      </footer>
    </div>
  );
}
